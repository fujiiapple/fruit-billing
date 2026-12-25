'use client';
import { useEffect, useRef } from 'react';
export default function Signature({ value, onChange }: { value: string; onChange: (v:string)=>void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const initial = useRef(value);
  useEffect(() => {
    if (!initial.current || !canvas.current) return;
    const image = new Image();
    image.onload = () => canvas.current?.getContext('2d')?.drawImage(image,0,0,480,160);
    image.src = initial.current;
  }, []);
  function point(e: React.PointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return [(e.clientX-r.left)*480/r.width,(e.clientY-r.top)*160/r.height] as const;
  }
  function finish(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return;
    drawing.current = false;
    onChange(e.currentTarget.toDataURL('image/png'));
  }
  return <div>
    <canvas ref={canvas} width={480} height={160} className="signature" aria-label="Draw shop signature"
      onPointerDown={e => {
        e.currentTarget.setPointerCapture(e.pointerId);
        const ctx = e.currentTarget.getContext('2d'); if (!ctx) return;
        ctx.strokeStyle='#17213b'; ctx.lineWidth=3; ctx.lineCap='round';
        ctx.beginPath(); ctx.moveTo(...point(e)); drawing.current=true;
      }}
      onPointerMove={e => { if (!drawing.current) return; const ctx=e.currentTarget.getContext('2d'); ctx?.lineTo(...point(e)); ctx?.stroke(); }}
      onPointerUp={finish} onPointerCancel={finish}/>
    <button type="button" className="secondary small" onClick={() => {
      canvas.current?.getContext('2d')?.clearRect(0,0,480,160); onChange('');
    }}>Clear signature</button>
  </div>;
}
