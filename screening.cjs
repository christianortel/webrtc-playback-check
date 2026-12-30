'use strict'
// Independent playback checks for a synchronized seven-browser integration.
// Log only numeric measurements and fixed labels. No media or identifiers.
const fs=require('node:fs')
module.exports=async function screening({sample,before,first,viewer,joinMs,wait,play,requireCheck,blocked}){
  let prev=first, stamp=Date.now(), minute=0, bucket
  const all={viewer,joinMs,seconds:0,checks:0,videoStalls:0,audioStalls:0,offline:0,smaller:0,unknown:0,hd:0,slow:0,
    longestProbe:0,firstMs:stamp-play,firstPosition:before.position,firstGuests:before.guests}
  const segment=()=>({start:prev.position,n:0,hd:0,slow:0,gaps:0,quiet:0,bad:0,maxGap:0,
    frames:0,dropped:0,freezes:0,freezeMs:0,minHeight:prev.height,seconds:0,lost:0,bytes:0})
  bucket=segment()
  function flush(){
    if(!bucket.n)return
    bucket.end=prev.position
    bucket.seconds=Number(bucket.seconds.toFixed(2))
    console.log('INTERVAL',JSON.stringify(bucket))
    bucket=segment()
  }
  requireCheck(first.guests===7&&first.position<=15&&first.playing,'all viewers from start')
  while(Date.now()-play<5500000){
    await wait(prev.position<5396?1900:350)
    const s=await sample(), now=Date.now()
    requireCheck(!s.closed&&s.src&&!blocked(),'source lost')
    if(!s.playing){
      flush()
      const result={...all,seconds:Math.round((now-play)/1000),end:s.position,lastChecked:prev.position,
        connections:s.connections,frames:s.frames-before.frames,dropped:s.dropped-before.dropped,total:s.total-before.total,
        freezes:s.freezes-before.freezes,freezeMs:Math.round((s.freezeSeconds-before.freezeSeconds)*1000),
        waits:s.waits,stalled:s.stalled,pauses:s.pauseEvents,disconnects:s.interruptions,maxGap:s.maxFrameGap,
        packets:s.packets-before.packets,lost:s.lost-before.lost,bytes:s.videoBytes+s.audioBytes-before.videoBytes-before.audioBytes,
        audioSeconds:s.audioSeconds-before.audioSeconds,concealed:s.concealed-before.concealed,received:s.received-before.received}
      console.log('SCREENING',JSON.stringify(result))
      if(process.env.GITHUB_STEP_SUMMARY){
        const lines=Object.entries(result).map(([k,v])=>'| '+k+' | '+v+' |')
        fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,'## Full screening\n\n| Metric | Value |\n|---|---:|\n'+lines.join('\n')+'\n')
      }
      requireCheck(result.end>=5399&&result.seconds>=5396&&prev.position>=5395&&result.checks>2000&&result.frames>16200,'full running time')
      requireCheck(!result.smaller&&result.firstGuests===7,'concurrent seats')
      requireCheck(!result.videoStalls&&!result.audioStalls&&!result.offline&&!result.disconnects&&result.connections===1,'continuous playback')
      console.log('PASS seven seats through natural end')
      return
    }
    const ms=now-stamp
    if(s.position<5399){
      const gap=Number(s.frames<=prev.frames||s.videoBytes<=prev.videoBytes||s.displayed<=prev.displayed)
      const silent=Number(s.audioBytes<=prev.audioBytes||s.energy<=prev.energy)
      const offline=Number(Boolean(!s.connected||s.selected&&!s.udp||s.relay||s.paused||s.muted))
      const hd=Number(s.height>=720),slow=Number(1000*(s.frames-prev.frames)<20*ms)
      all.checks++
      all.videoStalls+=gap;all.audioStalls+=silent;all.offline+=offline
      all.smaller+=Number(s.guests!==7);all.unknown+=Number(!s.selected)
      all.hd+=hd;all.slow+=slow
      all.longestProbe=Math.max(all.longestProbe,ms)
      bucket.n++;bucket.hd+=hd;bucket.slow+=slow;bucket.gaps+=gap;bucket.quiet+=silent;bucket.bad+=offline
      bucket.seconds+=ms/1000
      bucket.maxGap=Math.max(bucket.maxGap,s.recentGap)
      bucket.minHeight=Math.min(bucket.minHeight,s.height)
      bucket.frames+=s.frames-prev.frames
      bucket.dropped+=s.dropped-prev.dropped
      bucket.freezes+=s.freezes-prev.freezes
      bucket.freezeMs+=Math.round((s.freezeSeconds-prev.freezeSeconds)*1000)
      bucket.lost+=s.lost-prev.lost
      bucket.bytes+=s.videoBytes+s.audioBytes-prev.videoBytes-prev.audioBytes
    }
    prev=s
    stamp=now
    const m=Math.floor((now-play)/300000)
    if(m>minute){minute=m;flush()}
  }
  flush()
  requireCheck(false,'end timeout')
}
