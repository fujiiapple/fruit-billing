// Exercise the Elysia request pipeline without opening a network port.
export async function inject(app, url, method = 'GET', body, extraHeaders = {}) {
  const response = await app.handle(new Request('http://localhost' + url, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...extraHeaders,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }));
  return {
    status: response.status,
    headers: Object.fromEntries(response.headers),
    body: Buffer.from(await response.arrayBuffer()),
  };
}
