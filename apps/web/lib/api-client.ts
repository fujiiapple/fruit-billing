export async function api<T>(path:string, options?:RequestInit):Promise<T> {
  const response=await fetch('/api'+path,{
    ...options, cache:'no-store',
    headers:{...(options?.body?{'Content-Type':'application/json'}:{}),...options?.headers}
  });
  const data=await response.json().catch(()=>null);
  if (!response.ok || data===null) throw new Error(data?.error || 'Could not reach the billing service.');
  return data as T;
}
