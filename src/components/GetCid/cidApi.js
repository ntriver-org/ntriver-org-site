const API_ENDPOINT = 'https://ntriver.org/api/get-cid';

export async function requestConfirmationId(cleanIid, signal) {
  const isLocal =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
  const apiUrl = isLocal ? API_ENDPOINT : '/api/get-cid';

  const fetchOptions = {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ IID: cleanIid }),
    signal,
  };

  const response = await fetch(apiUrl, fetchOptions).catch(async (err) => {
    if (apiUrl !== API_ENDPOINT) return fetch(API_ENDPOINT, fetchOptions);
    throw err;
  });

  const data = await response.json().catch(() => null);
  return { ok: response.ok, status: response.status, data };
}
