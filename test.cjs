'use strict'
// A browser-side integration check for an invite-based WebRTC player.
// Only numerical playback metrics and fixed status labels may reach CI logs.
const {chromium}=require('playwright-core')
const fs=require('node:fs')
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const duration=Number(process.env.EXPECT_DURATION||5400)
const viewer=Number(process.env.TEST_VIEWER||0)
const fullGroup=process.env.FULL_GROUP==='1'
let phase='configuration',browser,page
function requireCheck(ok,name){ if(!ok){phase=name;throw Error('Check failed')} }
async function sample(){
  return page.evaluate(async()=>{
    const v=document.querySelector('video'), pc=window.testPeers.at(-1)
    const out={
      connections:window.testPeers.length, connected:pc?.connectionState==='connected',
      selected:false, relay:false, udp:false,
      src:v.srcObject instanceof MediaStream, muted:v.muted, paused:v.paused,
      playing:document.querySelector('#pause').dataset.playing==='true',
      closed:!document.querySelector('#entry').hidden,
      position:Math.floor(Number(document.querySelector('#timeline').value)),
      width:v.videoWidth,height:v.videoHeight,
      frames:0,videoBytes:0,audioBytes:0,energy:0,audioSeconds:0,freezes:0,freezeSeconds:0,
      total:v.getVideoPlaybackQuality().totalVideoFrames, dropped:v.getVideoPlaybackQuality().droppedVideoFrames,
      displayed:window.displayed||0,
      maxFrameGap:Math.round(window.maxFrameGap||0),
      guests:document.querySelectorAll('#members .member:not(:first-child) .ready').length,
      recentGap:Math.round(window.recentGap||0),lost:0,packets:0,concealed:0,received:0
    }
    if(window.playEvents)Object.assign(out,window.playEvents)
    window.recentGap=0
    if(!pc)return out
    const stats=await pc.getStats()
    const pair=[...stats.values()].find(r=>r.type==='transport'&&r.selectedCandidatePairId)?.selectedCandidatePairId
    for(const row of stats.values()){
      if(row.type==='candidate-pair'&&(pair?row.id===pair:row.nominated)&&row.state==='succeeded'){
        const candidates=[stats.get(row.localCandidateId),stats.get(row.remoteCandidateId)]
        out.selected=candidates.every(Boolean)
        out.relay=candidates.some(c=>c?.candidateType==='relay')
        out.udp=candidates[0]?.protocol==='udp'
      }
      if(row.type!=='inbound-rtp')continue
      if(row.kind==='video'){
        out.frames+=row.framesDecoded||0
        out.lost+=row.packetsLost||0
        out.packets+=row.packetsReceived||0
        out.videoBytes+=row.bytesReceived||0
        out.freezes+=row.freezeCount||0
        out.freezeSeconds+=Math.round((row.totalFreezesDuration||0)*100)/100
      }else if(row.kind==='audio'){
        out.audioBytes+=row.bytesReceived||0
        out.concealed+=row.concealedSamples||0
        out.received+=row.totalSamplesReceived||0
        out.energy+=Math.round((row.totalAudioEnergy||0)*1e5)/1e5
        out.audioSeconds+=Math.round(row.totalSamplesDuration||0)
      }
    }
    return out
  })
}
async function run(){
  const invite=new URL(process.env.TEST_INVITE)
  delete process.env.TEST_INVITE
  requireCheck(invite.protocol==='https:'&&!invite.username&&!invite.password&&invite.hash&&!invite.search,'invite')
  requireCheck(Number.isFinite(duration)&&duration>=10&&duration<=5500,'duration')
  requireCheck(Number.isInteger(viewer)&&viewer>=0&&viewer<=7,'viewer')
  phase='launch'
  browser=await chromium.launch({channel:process.env.TEST_BROWSER||'chrome',headless:true,
    args:['--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']})
  page=await browser.newPage({viewport:{width:1360,height:840},serviceWorkers:'block'})
  page.setDefaultTimeout(40000)
  await page.addInitScript(()=>{
    window.testPeers=[]
    window.RTCPeerConnection=class extends RTCPeerConnection{
      constructor(config){super(config);window.testPeers.push(this)}
    }
  })
  let forbidden=false
  await page.route('**/*',route=>{
    const req=route.request(), u=new URL(req.url())
    if(['data:','blob:'].includes(u.protocol))return route.continue()
    if(u.origin!==invite.origin||req.resourceType()==='media'||/\.(mp4|webm|m3u8|m4s)$|\/reel$/i.test(u.pathname)){
      forbidden=true;return route.abort()
    }
    return route.continue()
  })
  phase='open invitation'
  const start=Date.now()
  await page.goto(invite.href,{waitUntil:'domcontentloaded'})
  await page.fill('#nickname',viewer?'Viewer '+viewer:'External test')
  requireCheck(!await page.isVisible('#fileSelect'),'guest needs a file')
  // Late arrivals use the same invitation they opened before playback.
  const delay=viewer>2&&!process.env.JOIN_NOW?85000+(viewer-3)*65000:0
  if(delay)await wait(delay)
  const joined=Date.now()
  phase='join'
  await page.click('#takeSeat')
  phase='connect media'
  await page.locator('#entry').waitFor({state:'hidden',timeout:55000})
  const joinMs=Date.now()-(viewer?joined:start)
  console.log('Seat ready in ms',joinMs)
  phase='wait for host'
  if(fullGroup){
    requireCheck(viewer&&duration===5400,'screening configuration')
    await page.evaluate(()=>{
      window.playEvents={waits:0,stalled:0,interruptions:0,pauseEvents:0}
      const v=document.querySelector('video')
      let started=false
      v.addEventListener('playing',()=>{started=true})
      for(const [event,key] of [['waiting','waits'],['stalled','stalled'],['pause','pauseEvents']]){
        v.addEventListener(event,()=>{if(started&&document.querySelector('#pause').dataset.playing==='true')window.playEvents[key]++})
      }
      const pc=window.testPeers.at(-1)
      pc.addEventListener('connectionstatechange',()=>{
        if(started&&['disconnected','failed'].includes(pc.connectionState))window.playEvents.interruptions++
      })
    })
  }
  await page.waitForFunction(()=>document.querySelector('#pause').dataset.playing==='true'||!document.querySelector('#entry').hidden,null,{timeout:fullGroup?780000:viewer?120000:60000})
  requireCheck(await page.locator('#entry').isHidden(),'seat lost')
  const play=Date.now()
  const before=fullGroup?await sample():null
  phase='first video frame'
  await page.waitForFunction(()=>document.querySelector('video').videoWidth>0)
  await page.evaluate(()=>{
    const v=document.querySelector('video')
    let last=performance.now()
    function frame(now){
      window.displayed=(window.displayed||0)+1
      window.recentGap=Math.max(window.recentGap||0,now-last)
      window.maxFrameGap=Math.max(window.maxFrameGap||0,now-last)
      last=now
      v.requestVideoFrameCallback(frame)
    }
    v.requestVideoFrameCallback(frame)
  })
  await page.locator('#screen').hover()
  await page.click('#audio')
  phase='media verification'
  await wait(1800)
  let first=await sample()
  // ICE can still be nominating a path after Chrome has decoded live frames.
  // Wait for transport evidence and still require a verified direct link.
  for(let i=0;i<24&&!first.selected&&first.connected&&!first.relay;i++){
    await wait(250)
    first=await sample()
  }
  console.log('INITIAL',JSON.stringify(first))
  requireCheck(first.selected&&first.connected&&!first.relay&&first.src&&first.frames>0&&!first.muted,'direct video')
  requireCheck(first.audioBytes>0&&first.energy>0,'audible source')
  requireCheck(await page.locator('#file').evaluate(el=>!el.files.length),'empty file input')
  if(fullGroup){
    phase='full screening'
    await require('./screening.cjs')({sample,before,first,viewer,joinMs,wait,play,requireCheck,blocked:()=>forbidden})
    return
  }
  if(viewer){
    phase='group playback'
    await require('./group.cjs')({sample,first,viewer,joinMs,wait,play,requireCheck,blocked:()=>forbidden})
    return
  }
  await page.click('#react')
  await page.click('[aria-label="Popcorn"]')
  let last=first,stalls=0,silent=0,samples=0,dropouts=0,lastMinute=0
  while(Date.now()-play<(duration+40)*1000){
    await wait(Math.min(5000,Math.max(350,(duration-last.position)*500)))
    const s=await sample()
    const seconds=(Date.now()-play)/1000
    requireCheck(!s.closed&&s.src&&!forbidden,'invitation or source lost')
    const done=!s.playing&&s.position>=duration-2
    if(!done&&s.position<duration-1){
      samples++
      if(!s.connected||s.paused||s.relay)dropouts++
      if(s.displayed<=last.displayed||s.videoBytes<=last.videoBytes)stalls++
      if(s.energy<=last.energy||s.audioBytes<=last.audioBytes)silent++
    }
    if(Math.floor(seconds/60)>lastMinute||done){
      lastMinute=Math.floor(seconds/60)
      console.log('SAMPLE',JSON.stringify({seconds:Math.round(seconds),...s,stalls,silent,dropouts,samples}))
    }
    if(done){
      if(process.env.GITHUB_STEP_SUMMARY){
        const rows=[
          ['Playback',Math.round(seconds)+' seconds'],
          ['Time to ready',joinMs+' ms'],
          ['Decoded frames',s.frames],
          ['Dropped frames',s.dropped+' of '+s.total],
          ['Largest frame interval',s.maxFrameGap+' ms'],
          ['Freezes',s.freezes],
          ['Final video dimensions',s.width+' × '+s.height],
          ['Video and audio received',((s.videoBytes+s.audioBytes)/1e6).toFixed(1)+' MB'],
          ['Direct connections',s.connections],
          ['Samples without new pictures',stalls],
          ['Samples without audio energy',silent],
          ['Samples disconnected, paused or relayed',dropouts],
          ['Active playback samples',samples]
        ]
        fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,
          '## Browser playback\n\n| Measure | Result |\n|---|---:|\n'+rows.map(r=>'| '+r.join(' | ')+' |').join('\n')+'\n')
      }
      requireCheck(seconds>=duration-3&&s.frames>duration*3&&s.audioSeconds>=duration-8,'insufficient playback')
      requireCheck(s.connections===1&&!dropouts&&!stalls&&!silent,'interrupted playback')
      await page.click('#partner')
      await page.click('#end')
      console.log('PASS direct playback to end')
      return
    }
    last=s
  }
  requireCheck(false,'timeout waiting for natural end')
}
run().catch(async()=>{
  console.error('FAIL at',phase)
  if(page)try{console.error('LAST',JSON.stringify(await sample()))}catch{}
  process.exitCode=1
}).finally(async()=>{if(browser)await browser.close()})
