'use client';
import { useRef, useState } from 'react';
import { invoicePdfFilename } from '@fruit/billing';
import Icon from './Icon';

type PdfAction = 'download'|'share';

export default function DownloadInvoice({ id, customer }: { id:string; customer:string }) {
  const [busy,setBusy]=useState<PdfAction|null>(null);
  const [message,setMessage]=useState('');
  const shareReady=useRef<{file:File; preparedAt:number}|null>(null);
  const filename=invoicePdfFilename(customer,id);

  async function prepare(action:PdfAction) {
    const response=await fetch('/api/bills/'+encodeURIComponent(id)+'/pdf?action='+action,{cache:'no-store',credentials:'same-origin'});
    if (response.status===401 && typeof window!=='undefined') {
      window.dispatchEvent(new Event('fruit-auth-expired'));
      throw new Error('Please sign in to continue.');
    }
    if (!response.ok) {
      const data=await response.json().catch(()=>null);
      throw new Error(data?.error || 'Could not generate the PDF. Please try again.');
    }
    const blob=await response.blob();
    if (await blob.slice(0,5).text()!=='%PDF-') throw new Error('The server did not return a PDF. Please try again.');
    return new File([blob],filename,{type:'application/pdf'});
  }

  async function download() {
    if (busy) return;
    setBusy('download'); setMessage('');
    try {
      const file=await prepare('download'), url=URL.createObjectURL(file);
      const link=document.createElement('a');
      link.href=url; link.download=file.name; document.body.appendChild(link); link.click(); link.remove();
      window.setTimeout(()=>URL.revokeObjectURL(url),60000);
    } catch (err) {
      setMessage(err instanceof Error?err.message:'Could not download the PDF. Please try again.');
    } finally {setBusy(null);}
  }

  async function share() {
    if (busy) return;
    setBusy('share'); setMessage('');
    try {
      if (typeof navigator.share!=='function' || typeof navigator.canShare!=='function') {
        setMessage('This browser cannot share PDF files. Download the PDF to share it manually.'); return;
      }
      // Some browsers need a second tap after the PDF has been prepared.
      const ready=shareReady.current;
      const file=ready && Date.now()-ready.preparedAt<15000 ? ready.file : await prepare('share');
      shareReady.current={file,preparedAt:ready?.file===file?ready.preparedAt:Date.now()};
      if (!navigator.canShare({files:[file]})) {
        shareReady.current=null;
        setMessage('This browser cannot share PDF files. Download the PDF to share it manually.'); return;
      }
      if (navigator.userActivation && !navigator.userActivation.isActive) {
        setMessage('PDF ready. Tap Share PDF again.'); return;
      }
      await navigator.share({files:[file],title:'Bill '+id});
      shareReady.current=null;
    } catch (err) {
      if (err instanceof Error && err.name==='AbortError') { shareReady.current=null; return; }
      setMessage(err instanceof Error && err.name==='NotAllowedError'
        ? 'Sharing was unavailable. Try again or download the PDF.'
        : err instanceof Error?err.message:'Could not share the PDF. Please try again.');
    } finally {setBusy(null);}
  }
  return <>
    <button type="button" className="primary" aria-busy={busy==='download'} disabled={!!busy} onClick={()=>void download()}>
      <Icon name="down" size={18}/>{busy==='download'?'Preparing PDF…':'Download PDF'}
    </button>
    <button type="button" className="secondary" aria-busy={busy==='share'} disabled={!!busy} onClick={()=>void share()}>
      <Icon name="share" size={18}/>{busy==='share'?'Preparing…':'Share PDF'}
    </button>
    {message && <p role="status" className="muted">{message}</p>}
  </>;
}
