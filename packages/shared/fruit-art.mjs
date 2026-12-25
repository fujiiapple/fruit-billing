// Original, reusable vector artwork for invoice headers. Coordinates use a 200 × 90 view box.
const shapes=[];
const path=(d,fill,stroke,strokeWidth=1.2)=>shapes.push({d,fill,stroke,strokeWidth});
const round=(n)=>Math.round(n*100)/100;
function ellipse(x,y,rx,ry) {
  const k=0.55228475, a=rx*k, b=ry*k;
  return `M ${round(x-rx)} ${y} C ${round(x-rx)} ${round(y-b)} ${round(x-a)} ${round(y-ry)} ${x} ${round(y-ry)} C ${round(x+a)} ${round(y-ry)} ${round(x+rx)} ${round(y-b)} ${round(x+rx)} ${y} C ${round(x+rx)} ${round(y+b)} ${round(x+a)} ${round(y+ry)} ${x} ${round(y+ry)} C ${round(x-a)} ${round(y+ry)} ${round(x-rx)} ${round(y+b)} ${round(x-rx)} ${y} Z`;
}
const leaf='#6b9346', darkLeaf='#416731', vein='#a7bd65';
const ink='#68402b', gold='#e8a12b';
// A soft ground shadow.
path(ellipse(100,81,94,5),'#f0e5d5');
// Mango foliage and stem.
path('M 28 35 C 23 26 21 22 15 19 C 22 19 29 23 32 32 Z',darkLeaf,darkLeaf);
path('M 28 29 C 16 30 8 24 5 16 C 17 14 26 19 31 27 Z',leaf,darkLeaf);
path('M 9 18 C 17 20 22 23 28 27',null,vein,1);
path('M 29 33 C 33 23 37 20 44 17 C 44 25 37 31 30 35 Z',leaf,darkLeaf);
// Mango.
path('M 28 32 C 39 28 51 34 54 46 C 58 60 47 72 29 77 C 20 80 10 80 6 77 C 11 71 12 63 12 54 C 12 44 18 35 28 32 Z','#f7b735','#ad6520',1.5);
path('M 9 75 C 22 72 37 65 49 52 C 46 65 38 73 24 77 C 17 79 11 78 9 75 Z','#e58b27');
path('M 18 48 C 20 39 28 35 36 36 C 27 38 23 42 21 50 Z','#ffe193');
path('M 43 37 C 49 41 51 46 52 51 C 47 48 45 42 43 37 Z','#ef8c36');
// Apple stem and leaves.
path('M 70 35 C 71 28 73 24 77 20 L 80 22 C 76 27 74 31 74 37 Z','#795232',ink);
path('M 75 28 C 81 18 91 17 99 19 C 94 27 84 31 75 30 Z',leaf,darkLeaf);
path('M 78 28 C 85 24 90 22 96 20',null,vein,1);
// Apple.
path('M 71 37 C 61 31 51 34 47 44 C 42 54 46 70 56 78 C 62 84 67 81 72 80 C 77 82 83 84 90 77 C 99 68 102 51 96 42 C 91 34 81 32 71 37 Z','#d74d3b','#983b2d',1.6);
path('M 48 57 C 50 70 58 79 67 79 C 73 78 78 79 84 77 C 78 82 73 80 70 79 C 60 86 49 74 48 57 Z','#b43d35');
path('M 52 47 C 54 40 62 37 68 39 C 61 41 56 45 54 51 Z','#f89878');
path('M 78 39 C 84 37 91 40 94 45 C 88 41 83 41 78 41 Z','#ed7057');
// Orange foliage and stem.
path('M 119 35 C 118 29 119 25 122 21 L 125 23 C 122 28 122 31 123 36 Z','#795232',ink);
path('M 122 28 C 129 18 139 16 148 17 C 142 25 132 30 122 30 Z',leaf,darkLeaf);
path('M 125 28 C 131 24 138 21 145 19',null,vein,1);
path('M 119 29 C 111 23 103 23 97 24 C 103 30 110 33 119 32 Z',darkLeaf,darkLeaf);
// Whole orange.
path('M 121 32 C 135 32 145 43 146 56 C 148 70 137 81 122 82 C 108 83 98 75 96 61 C 94 45 105 34 121 32 Z','#f18d24','#b75c1e',1.5);
path('M 99 58 C 98 46 107 37 119 36 C 109 40 104 47 103 57 Z','#ffc864');
path('M 105 75 C 117 82 134 80 142 69 C 138 80 119 86 105 75 Z','#d96e20');
for (const [x,y] of [[135,45],[139,50],[136,55],[141,59],[134,64],[132,49],[130,70]]) {
  path(ellipse(x,y,0.75,0.75),'#d67020');
}
// Grape leaf and curling stem.
path('M 165 37 C 165 29 170 22 177 19 C 181 17 186 17 189 19 C 180 19 173 24 170 37 Z','#765335',ink);
path('M 171 28 C 174 17 184 12 194 12 C 191 17 189 19 186 21 C 191 21 195 23 197 26 C 187 31 179 32 171 28 Z',leaf,darkLeaf);
path('M 174 27 C 180 22 186 18 191 15 M 181 23 L 190 25',null,vein,1);
path('M 168 30 C 164 19 154 17 147 18 C 151 23 153 25 157 27 C 151 27 149 29 147 32 C 155 36 162 34 168 30 Z',darkLeaf,darkLeaf);
// Grapes, layered from the bottom upward.
const grapes=[
  [169,73,6.7],[177,66,7],[161,66,7.2],[185,58,7.2],[170,58,7.5],[153,58,7.1],
  [178,49,7.7],[163,49,7.8],[148,49,7.3],[187,42,7.1],[173,40,7.8],[157,40,7.6],[145,39,6.5]
];
grapes.forEach(([x,y,r],i)=>{
  const colors=['#78578e','#86629a','#694b80','#916ba2'];
  path(ellipse(x,y,r,r*1.03),colors[i%colors.length],'#513b66',1.15);
  path(ellipse(x-r*0.28,y-r*0.33,round(r*0.29),round(r*0.18)),'#b99ac9');
});
// A cut orange in front, with pale pith and individual segments.
path('M 105 58 C 115 58 123 66 123 75 C 123 78 122 80 121 82 L 86 82 C 83 78 84 72 87 67 C 91 61 97 58 105 58 Z','#f59a27','#b75c20',1.3);
path('M 105 61 C 114 61 120 68 120 76 C 120 78 120 80 119 81 L 88 81 C 86 77 87 72 90 68 C 93 63 99 61 105 61 Z','#ffdfa0');
path('M 103 77 L 91 74 C 91 70 94 67 97 66 Z','#f18b22');
path('M 104 75 L 99 65 C 102 63 105 63 107 64 Z','#f6a22c');
path('M 107 76 L 109 64 C 113 65 116 68 117 71 Z','#ee8620');
path('M 108 78 L 118 73 C 119 76 118 78 117 80 Z','#f5a12c');
path('M 101 78 L 91 76 C 90 77 91 79 92 80 Z','#f6a22c');
path(ellipse(105,78,2.2,1.7),'#ffe6af');
export const invoiceFruitArt={width:200,height:90,shapes};

export function invoiceFruitSvg() {
  const paths=shapes.map(s=>`  <path d="${s.d}" fill="${s.fill || 'none'}"${s.stroke ? ` stroke="${s.stroke}" stroke-width="${s.strokeWidth}" stroke-linejoin="round" stroke-linecap="round"` : ''}/>`).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${invoiceFruitArt.width} ${invoiceFruitArt.height}">\n${paths}\n</svg>\n`;
}
