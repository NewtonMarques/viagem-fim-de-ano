(() => {
  "use strict";

  const protocol = "bora-viajar/sync/v1";
  const encoder = new TextEncoder();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const secretLength = 32;
  const ivLength = 12;

  function encodeBase64url(bytes) {
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function decodeBase64url(value) {
    if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value)) {
      throw new Error("Dados de sincronização inválidos.");
    }

    const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
    if (encodeBase64url(bytes) !== value) throw new Error("Dados de sincronização inválidos.");
    return bytes;
  }

  function getCrypto() {
    const crypto = globalThis.crypto;
    if (!crypto?.subtle) throw new Error("A sincronização requer um navegador com acesso seguro por HTTPS.");
    return crypto;
  }

  function generateSecret() {
    return encodeBase64url(getCrypto().getRandomValues(new Uint8Array(secretLength)));
  }

  function isSecret(value) {
    if (typeof value !== "string" || value.length !== 43) return false;
    try {
      return decodeBase64url(value).length === secretLength;
    } catch {
      return false;
    }
  }

  function getEndpoint(endpoint) {
    try {
      const url = new URL(endpoint);
      if (url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash) {
        return url;
      }
    } catch {
      // Report invalid and insecure addresses through the same message.
    }
    throw new Error("O endereço do serviço de sincronização é inválido.");
  }

  function keyPurpose(purpose) {
    return { name: "HKDF", hash: "SHA-256", salt: encoder.encode(protocol), info: encoder.encode(purpose) };
  }

  function encryptionParams(id, revision, iv) {
    return {
      name: "AES-GCM",
      iv,
      additionalData: encoder.encode(`${protocol}/${id}/${revision}`),
      tagLength: 128,
    };
  }

  async function readJson(response) {
    try {
      return await response.json();
    } catch {
      throw new Error("O serviço respondeu com dados de sincronização inválidos.");
    }
  }

  async function connect(endpoint, secret) {
    if (!isSecret(secret)) throw new Error("O link desta lista é inválido.");

    const url = getEndpoint(endpoint);
    const crypto = getCrypto();
    const material = await crypto.subtle.importKey("raw", decodeBase64url(secret), "HKDF", false, ["deriveBits", "deriveKey"]);
    const [listBits, bearerBits, key] = await Promise.all([
      crypto.subtle.deriveBits(keyPurpose("list-id"), material, 256),
      crypto.subtle.deriveBits(keyPurpose("bearer"), material, 256),
      crypto.subtle.deriveKey(keyPurpose("encryption-key"), material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]),
    ]);

    const id = encodeBase64url(new Uint8Array(listBits));
    const bearer = encodeBase64url(new Uint8Array(bearerBits));
    url.pathname = `${url.pathname.replace(/\/+$/, "")}/v1/lists/${id}`;

    async function request(method, body) {
      const headers = { Accept: "application/json", Authorization: `Bearer ${bearer}` };
      if (body !== undefined) headers["Content-Type"] = "application/json";
      try {
        return await fetch(url.href, {
          method,
          headers,
          body,
          cache: "no-store",
          credentials: "omit",
          redirect: "error",
          referrerPolicy: "no-referrer",
          signal: globalThis.AbortSignal?.timeout?.(12000),
        });
      } catch {
        throw new Error("Não foi possível conectar ao serviço de sincronização.");
      }
    }

    function checkResponse(response) {
      if (!response.ok) throw new Error(`O serviço de sincronização respondeu com erro (${response.status}).`);
    }

    async function read() {
      const response = await request("GET");
      if (response.status === 404) return null;
      checkResponse(response);
      const payload = await readJson(response);
      const revision = payload?.revision;
      if (!Number.isSafeInteger(revision) || revision < 1) {
        throw new Error("O serviço respondeu com uma versão inválida da lista.");
      }

      try {
        const iv = decodeBase64url(payload.iv);
        const ciphertext = decodeBase64url(payload.ciphertext);
        if (iv.length !== ivLength || ciphertext.length <= 16) throw new Error("Lista criptografada inválida.");
        const plaintext = await crypto.subtle.decrypt(encryptionParams(id, revision, iv), key, ciphertext);
        return { revision, snapshot: JSON.parse(decoder.decode(plaintext)) };
      } catch {
        throw new Error("Não foi possível abrir a lista criptografada.");
      }
    }

    async function write(expectedRevision, snapshot) {
      if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0 || expectedRevision >= Number.MAX_SAFE_INTEGER) {
        throw new Error("A versão da lista é inválida.");
      }

      let plaintext;
      try {
        plaintext = JSON.stringify(snapshot);
        if (plaintext === undefined) throw new Error("Lista vazia.");
      } catch {
        throw new Error("A lista contém dados que não podem ser sincronizados.");
      }

      const revision = expectedRevision + 1;
      const iv = crypto.getRandomValues(new Uint8Array(ivLength));
      const encrypted = await crypto.subtle.encrypt(encryptionParams(id, revision, iv), key, encoder.encode(plaintext));
      const response = await request("PUT", JSON.stringify({
        expectedRevision,
        iv: encodeBase64url(iv),
        ciphertext: encodeBase64url(new Uint8Array(encrypted)),
      }));

      if (response.status === 409) return { conflict: true };
      checkResponse(response);
      const payload = await readJson(response);
      if (payload?.revision !== revision) throw new Error("O serviço retornou uma versão inesperada da lista.");
      return { revision };
    }

    return { read, write };
  }

  window.travelSyncTransport = { generateSecret, isSecret, connect };
})();
