import { PDFDocument, rgb, type PDFPage, type PDFFont } from 'pdf-lib';
import 'regenerator-runtime/runtime.js';
import fontkit from '@pdf-lib/fontkit';
import { amountInWords, billDisplayId, formatBillDate, formatBillTimestamp, invoiceFruitArt } from '@fruit/billing';
import { HttpError } from './validation.ts';
import type { Bill } from './domain.ts';
import { pdfFonts } from './pdf-fonts.ts';

export type PdfAction = 'download'|'share';
export async function invoicePdf(bill:Bill, action?:{kind:PdfAction; at:Date}) {
  const doc = await PDFDocument.create();
  doc.setCreationDate(new Date(bill.createdAt));
  doc.setModificationDate(action?.at || new Date(bill.createdAt));
  doc.registerFontkit(fontkit);
  const fonts:Record<string,{source:ReturnType<typeof fontkit.create>; embedded:PDFFont}> = {};
  for (const [key,encoded] of Object.entries(pdfFonts)) {
    const data=Uint8Array.from(Buffer.from(encoded,'base64') as ArrayLike<number>);
    fonts[key] = { source:fontkit.create(data), embedded:await doc.embedFont(data,{subset:true}) };
  }
  const ink = rgb(0.12,0.17,0.29);
  let page!:PDFPage;
  let y=0;
  function addPage() { page = doc.addPage([595,842]); y = 790; }
  function runs(value:unknown, bold = false) {
    const preferred = bold ? ['bold','devanagariBold','extended'] : ['regular','devanagari','extended'];
    const result:{key:string; text:string}[] = [];
    for (const char of String(value ?? '').replace(/[\r\n\t]/g,' ')) {
      const key = preferred.find(k => fonts[k].source.hasGlyphForCodePoint(char.codePointAt(0)!));
      if (!key) throw new HttpError(422,'This PDF font cannot display a character in the invoice. Use Print invoice instead.');
      const last = result[result.length-1];
      if (last?.key === key) last.text += char;
      else result.push({key,text:char});
    }
    return result;
  }
  function width(s:unknown,size:number,bold=false) {
    return runs(s,bold).reduce((sum,r)=>sum+fonts[r.key].embedded.widthOfTextAtSize(r.text,size),0);
  }
  function text(s:unknown,x:number,at:number,size=11,bold=false) {
    for (const r of runs(s,bold)) {
      const font=fonts[r.key].embedded;
      page.drawText(r.text,{x,y:at,size,font,color:ink});
      x += font.widthOfTextAtSize(r.text,size);
    }
  }
  function wrap(s:unknown,size:number,bold:boolean,maxWidth:number) {
    const lines=[]; let line='';
    for (const word of String(s ?? '').split(/\s+/)) {
      const candidate=line?line+' '+word:word;
      if (width(candidate,size,bold)<=maxWidth) { line=candidate; continue; }
      if (line) { lines.push(line); line=''; }
      for (const char of word) {
        if (line && width(line+char,size,bold)>maxWidth) { lines.push(line); line=''; }
        line+=char;
      }
    }
    if (line) lines.push(line);
    return lines.length?lines:[''];
  }
  function paragraph(s:unknown,size=11,bold=false,maxWidth=505) {
    for (const line of wrap(s,size,bold,maxWidth)) {
      if (y<60) addPage();
      text(line,45,y,size,bold); y-=size+5;
    }
  }
  function rule() {
    page.drawLine({start:{x:45,y},end:{x:550,y},thickness:1,color:ink}); y-=18;
  }
  function headings() {
    text('#',45,y,11,true); text('Fruit',65,y,11,true); text('Quantity',245,y,11,true);
    text('Rate (Rs)',350,y,11,true); text('Amount (Rs)',450,y,11,true); y-=20;
  }
  addPage();
  function artColor(hex:string) {
    const channel=(i:number)=>parseInt(hex.slice(i,i+2),16)/255;
    return rgb(channel(1),channel(3),channel(5));
  }
  const artScale=0.7, artTop=805;
  for (const shape of invoiceFruitArt.shapes) {
    page.drawSvgPath(shape.d,{
      x:410,y:artTop,scale:artScale,
      ...(shape.fill ? {color:artColor(shape.fill)} : {}),
      ...(shape.stroke ? {borderColor:artColor(shape.stroke),borderWidth:shape.strokeWidth} : {})
    });
  }
  paragraph(bill.shop.name,22,true,350);
  if (bill.shop.vendor) paragraph(bill.shop.vendor,12,false,350);
  if (bill.shop.address) paragraph(bill.shop.address,10,false,350);
  if (bill.shop.phone) paragraph('Phone: '+bill.shop.phone,10,false,350);
  y=Math.min(y,artTop-invoiceFruitArt.height*artScale-10);
  y-=5; rule();
  const displayId=billDisplayId(bill);
  const statusTag=bill.customerId && !bill.isLatest ? '  (Superseded)' : '';
  paragraph('Bill '+displayId+statusTag+'   |   '+formatBillDate(bill.date),12,true);
  const created=formatBillTimestamp(bill.createdAt);
  if (created) paragraph('Bill created: '+created,11);
  if (action) {
    const timestamp=formatBillTimestamp(action.at);
    if (timestamp) paragraph((action.kind==='download'?'Downloaded at: ':'Shared at: ')+timestamp,11);
  }
  paragraph('Billed to: '+bill.customer,12);
  if (bill.customerSnapshot?.address) paragraph(bill.customerSnapshot.address,10);
  if (bill.customerSnapshot?.phone) paragraph('Phone: '+bill.customerSnapshot.phone,10);
  y-=8; if (y<100) addPage(); headings();
  for (const [position,item] of bill.items.entries()) {
    const cells = [
      [String(position+1)], wrap(item.name,11,false,170), wrap(item.quantity+' '+item.unit,11,false,100),
      wrap(item.rate,11,false,95), wrap(item.amount,11,false,100)
    ];
    const height=Math.max(...cells.map(c=>c.length))*15+4;
    if (y-height<60) { addPage(); headings(); }
    cells.forEach((lines,col)=>lines.forEach((line,n)=>text(line,[45,65,245,350,450][col],y-n*15)));
    y-=height;
  }
  if (bill.carriedUnpaid && Number(bill.previousBalance)>0) {
    if (y<120) addPage();
    y-=4;
    const prev=bill.carriedUnpaid;
    paragraph('New items subtotal: Rs '+bill.itemsTotal,11,false);
    paragraph(
      'Previous unpaid balance ('+(bill.baseBillId || prev.fromBillId)+' #'+prev.fromVersion+', '+formatBillDate(prev.fromDate)+'): Rs '+prev.unpaid,
      11,true
    );
    paragraph(
      '  Prior total: Rs '+prev.billTotal+'  |  Paid: Rs '+prev.paid+(prev.previousCarried?'  |  Earlier carry-forward: Rs '+prev.previousCarried:''),
      9,false
    );
    if (prev.items.length) {
      for (const item of prev.items) {
        paragraph('  - '+item.name+' ('+item.quantity+' '+item.unit+' x '+item.rate+') = Rs '+item.amount,9,false);
      }
    }
  }
  if (y<190) addPage();
  y-=5; rule();
  paragraph('Grand total: Rs '+bill.total,16,true);
  if (bill.customerId || Number(bill.paid)>0 || bill.payments.length>0) {
    const statusLabel=bill.paymentStatus==='paid'?'FULLY SETTLED':bill.paymentStatus==='partial'?'PARTIALLY PAID':'UNPAID';
    paragraph('Paid till date: Rs '+bill.paid+'   |   Balance due: Rs '+bill.balance+' ('+statusLabel+')',11,true);
    if (bill.payments.length>0) {
      y-=2;
      paragraph('Payment history:',9,true);
      for (const p of [...bill.payments].reverse()) {
        paragraph(
          '  #'+(p.entryNumber || 1)+' '+formatBillTimestamp(p.paidAt)+' | '+p.method.toUpperCase()+': Rs '+p.amount+
            (p.paidTillDate?' (Paid till date: Rs '+p.paidTillDate+')':'')+(p.note?' - '+p.note:''),
          8,false
        );
      }
    }
  }
  paragraph(amountInWords(bill.total),11);
  y-=10;
  const bottomY=y;
  text('Total items: '+bill.items.length,45,bottomY,10);
  if (bill.shop.signature) {
    try {
      const bytes=new Uint8Array(Buffer.from(bill.shop.signature.split(',')[1],'base64'));
      const image=bill.shop.signature.startsWith('data:image/png')?await doc.embedPng(bytes):await doc.embedJpg(bytes);
      const scaled=image.scaleToFit(130,35);
      page.drawImage(image,{x:550-scaled.width,y:bottomY-scaled.height,width:scaled.width,height:scaled.height});
    } catch { /* An unreadable optional image is omitted. */ }
  }
  const signLabel='Authorised signature';
  text(signLabel,550-width(signLabel,10),bottomY-44,10);
  y=bottomY-62;
  y-=5; paragraph('Thank you, visit again!',11,true);
  return doc.save();
}
