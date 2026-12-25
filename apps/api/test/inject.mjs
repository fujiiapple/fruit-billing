// Exercise the Elysia request pipeline without opening a network port.
export async function inject(app,url,method='GET',body) {
  const response=await app.handle(new Request('http://localhost'+url,{
    method,
    ...(body===undefined?{}:{headers:{'content-type':'application/json'},body:JSON.stringify(body)})
  }));
  return {status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())};
}
