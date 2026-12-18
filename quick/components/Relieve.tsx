// Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s
import {memo} from 'react'
import {fuentes} from '@/quick/lib/aux'

// Project a density surface. Each depth band represents a configured upstream source.
const ancho=990, n=fuentes.length, m=122
function punto(i:number,j:number){
  const z=i/(n-1), t=j/m
  const x=ancho*t+(z-.5)*135
  const pico=(u:number,v:number,a:number,b:number)=>Math.exp(-(((t-u)/a)**2+((z-v)/b)**2))
  const h=131*pico(.655,.34,.109,.24)+64*pico(.40,.52,.104,.24)+79*pico(.9,.51,.113,.24)+55*pico(.79,.86,.16,.27)+32*pico(.22,.75,.092,.22)+34*pico(.52,.83,.147,.25)
  const y=121+z*145-h*(.93+.09*Math.cos(43*t-4*z)+.045*Math.sin(84*t+6*z))+
    7*Math.sin(t*28+z*12)+4*Math.sin(t*54-z*15)+4*Math.sin(113*t+z*5)+5*Math.cos(z*19+t*14)
  return [Number(x.toFixed(1)),Number(y.toFixed(1))]
}
const cortes=Array.from({length:n},(_,i)=>Array.from({length:m+1},(_,j)=>punto(i,j)))
const balizas=[[11,30],[22,49],[15,80],[24,109],[34,69],[37,92],[20,63]]
const caminos=cortes.map((fila,i)=>{
  const luz=Math.max(0.08,1-Math.abs((i/n)-.48)*1.5)
  const malla=i?fila.map((p,j)=>'M'+cortes[i-1][j]+'L'+p).join(''):''
  return <g key={i}>
    <path d={'M'+fila.join('L')+'V300H-100Z'} fill="#0c0e10"/>
    <path d={'M'+fila.join('L')} stroke="url(#cobre)" opacity={luz} fill="none" strokeWidth=".88"/>
    <path d={malla} stroke="url(#cobre)" opacity={luz*.69} fill="none" strokeWidth=".72"/>
    {fila.map((p,j)=>((j*3+i*7)%17===0)?<circle key={j} cx={p[0]} cy={p[1]} r=".95" fill="#ffac68" opacity={luz}/>:null)}
  </g>
})
function Relieve(){
  return <svg className="relieve" viewBox="0 0 990 260" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id="cobre" x1="0%" x2="100%"><stop stopColor="#341f17"/><stop offset=".4" stopColor="#e9691d"/><stop offset=".65" stopColor="#ff812f"/><stop offset=".87" stopColor="#e46119"/><stop offset="1" stopColor="#76361d"/></linearGradient>
      <pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".85" fill="#7e6556" opacity=".56"/></pattern>
      <radialGradient id="aura"><stop stopColor="#ff7a27" stopOpacity=".21"/><stop offset="1" stopColor="#ff6e1d" stopOpacity="0"/></radialGradient>
      <radialGradient id="luz"><stop stopColor="#ffbd75"/><stop offset=".23" stopColor="#ff701f" stopOpacity=".8"/><stop offset="1" stopColor="#ff6018" stopOpacity="0"/></radialGradient>
    </defs>
    <path fill="url(#grid)" d="M0 0H990V260H0z"/>
    <ellipse cx="640" cy="166" rx="320" ry="154" fill="url(#aura)"/>
    {caminos}
    {balizas.map(([i,j],k)=>{
      const [x,y]=cortes[i][j],h=k===2?18:k%2?50:28
      return <g key={k} transform={'translate('+x+','+y+')'}>
        <path d={'M0 -'+h+'V0'} stroke="#fe8139" strokeWidth="1" strokeDasharray="2 3"/>
        <circle r="16" fill="url(#luz)"/><circle r="3.4" fill="#ffe5b7" stroke="#ff863c" strokeWidth="1.5"/>
        <g transform={'translate(0,-'+h+')'}><circle r={k%3===2?5:3.2} fill="#141313" stroke="#ff893b" strokeWidth="1.4"/>{k%3===2&&<circle r="10" fill="none" stroke="#ff893b" opacity=".32"/>}</g>
      </g>
    })}
  </svg>
}
export default memo(Relieve)
