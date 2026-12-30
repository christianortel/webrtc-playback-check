'use strict'
// Group integration uses a single continuous host session. Only emit
// numerical aggregates. Never log a URL, WebRTC description or address.
const fs=require('node:fs')
module.exports=async function group({sample,first,viewer,joinMs,wait,play,requireCheck,blocked}){
  let prev=first, stamp=Date.now(), peak=0, checks=0, missing=0, silent=0, bad=0, unknown=0, row
  const flush=()=>{
    if(!row)return
    console.log('WINDOW',JSON.stringify(row))
    row=null
  }
  while(Date.now()-play<910000){
    await wait(2000)
    const s=await sample(), now=Date.now()
    requireCheck(!s.closed&&s.src&&!blocked(),'source lost')
    if(!s.playing){
      flush()
      const result={viewer,joinMs,checks,peak,missing,silent,bad,unknown,seconds:Math.round((stamp-play)/1000),
        freezes:prev.freezes,maxGap:prev.maxFrameGap,connections:prev.connections}
      console.log('GROUP',JSON.stringify(result))
      if(process.env.GITHUB_STEP_SUMMARY){
        const lines=Object.entries(result).map(([k,v])=>'| '+k+' | '+v+' |')
        fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,'## Concurrent playback\n\n| Metric | Value |\n|---|---:|\n'+lines.join('\n')+'\n')
      }
      requireCheck(checks>=10&&peak===7&&prev.frames>0,'group incomplete')
      requireCheck(!missing&&!silent&&!bad&&prev.connections===1,'playback continuity')
      console.log('PASS concurrent playback')
      return
    }
    const gaps=Number(s.frames<=prev.frames||s.videoBytes<=prev.videoBytes||s.displayed<=prev.displayed)
    const silence=Number(s.audioBytes<=prev.audioBytes||s.energy<=prev.energy)
    const offline=Number(Boolean(!s.connected||s.selected&&!s.udp||s.relay||s.paused||s.muted))
    if(!s.selected)unknown++
    const guests=s.guests===prev.guests?s.guests:0
    if(row&&row.guests!==guests)flush()
    if(!row)row={viewer,guests,start:prev.position,end:0,ms:0,n:0,stalls:0,silent:0,bad:0,
      gap:0,hd:0,w:0,h:0,minHeight:s.height,lowFrames:0,freezeMs:0,
      frames:0,total:0,dropped:0,freezes:0,packets:0,lost:0,concealed:0,received:0,videoBytes:0,audioBytes:0}
    row.ms+=now-stamp
    row.n++
    row.end=s.position
    row.stalls+=gaps
    row.silent+=silence
    row.bad+=offline
    row.gap=Math.max(row.gap,s.recentGap)
    row.w=s.width
    row.h=s.height
    row.minHeight=Math.min(row.minHeight,s.height)
    row.hd+=Number(s.height>=720)
    row.lowFrames+=Number((s.frames-prev.frames)*1000/(now-stamp)<20)
    row.freezeMs+=Math.round((s.freezeSeconds-prev.freezeSeconds)*1000)
    for(const key of ['frames','total','dropped','freezes','packets','lost','concealed','received','videoBytes','audioBytes'])row[key]+=s[key]-prev[key]
    checks++
    peak=Math.max(s.guests,peak)
    missing+=gaps
    silent+=silence
    bad+=offline
    prev=s
    stamp=now
    if(row.n>=5)flush()
  }
  flush()
  requireCheck(false,'host did not finish')
}
