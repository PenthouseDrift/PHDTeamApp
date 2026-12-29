export const css=`
.dr a{color:#ffbf61}.dr details{font-size:12px;color:#b4b7c4;padding:10px 0}.dr section>small{margin-bottom:14px!important}.dr header{z-index:1}
.dr{position:absolute;inset:0;overflow:hidden;display:flex;flex-direction:column;background:#061717;color:white;font:500 14px system-ui;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;isolation:isolate}
.dr *{box-sizing:border-box}
.dr button,.dr select{font:700 14px system-ui;color:white;min-height:42px;cursor:pointer;background:#163435;border:1px solid #ffffff20;border-radius:11px;padding:9px 13px;touch-action:manipulation}
.dr button:hover,.dr button.active,.dr button:active{border-color:#ff663c;background:#383038}
.dr button:disabled{opacity:.7;cursor:default}
.dr em,.dr strong,.dr b{font-weight:950;font-style:italic}
.dr em,.dr small,.dr .active,.dr .buy{color:#72f5c7}
.dr small{display:block;font-size:11px;letter-spacing:.6px;margin:3px 0}
.dr .scene{position:absolute;inset:0;touch-action:none}
.dr.garage .scene{height:42%;cursor:grab}
.dr header,.dr .line,.dr .controls,.dr nav{display:flex;align-items:center;justify-content:space-between;gap:8px}
.dr header{position:absolute;top:0;left:0;right:0;padding:12px 15px;background:linear-gradient(#090a12eb,transparent);font-size:clamp(12px,3vw,17px);text-shadow:0 1px 4px black}
.dr header button,.dr .tools button,.dr .end{background:#10111ad9;font-size:13px}
.dr section{position:absolute;top:41%;bottom:70px;left:0;right:0;overflow:auto;padding:16px max(16px,calc(50% - 315px));border-radius:20px 20px 0 0;background:linear-gradient(#1b1c29,#0e0e18);border-top:1px solid #ffffff26}
.dr footer{position:absolute;bottom:0;left:0;right:0;padding:8px max(16px,calc(50% - 315px)) 12px}
.dr .line,.dr nav{margin-bottom:10px}
.dr .line button[aria-pressed]{flex:1;width:auto;min-height:46px;font-size:15px}
.dr .line select,.dr nav button,.dr .buy{flex:1;min-width:0}
.dr section>select{width:100%}
.dr .grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.dr .grid button{text-align:left}
.dr .choices{display:flex;gap:7px;flex-wrap:wrap;margin-top:10px}
.dr i{display:inline-block;width:13px;height:13px;border-radius:50%;margin-right:6px;vertical-align:middle;border:1px solid #fff5}
.dr .on,.dr .go,.dr .gas,.dr button.go:hover,.dr button.gas:hover,.dr button.gas:active{background:linear-gradient(110deg,#ff966e,#ff522f);color:#151019}
.dr .go{width:100%;font-size:18px;font-weight:900;min-height:50px}
.dr p{color:#d0d0dc;line-height:1.45;font-size:13px}
.dr .hud{position:absolute;inset:0;touch-action:none}
.dr b{font-size:24px}
.dr .map{position:absolute;top:85px;left:14px;width:min(26vw,150px);height:17%;filter:drop-shadow(0 1px 4px #000)}
.dr .tools{position:absolute;right:12px;top:80px;display:grid;gap:6px}
.dr .meter,.dr .feed,.dr .hint,.dr .modal,.dr .error{position:absolute;left:50%;transform:translateX(-50%);background:#0b0d18dc;border:1px solid #ffffff30;padding:10px 15px;border-radius:14px;text-align:center}
.dr .meter{bottom:121px;white-space:nowrap}
.dr .meter em{margin-left:10px}
.dr .feed{top:17%;color:#ffc64a}
.dr .feed:empty{display:none}
.dr .hint{width:min(88%,425px);top:27%;font-size:13px;pointer-events:none}
.dr .hint strong{font-size:19px}
.dr .controls{position:absolute;bottom:17px;left:3%;right:3%}
.dr .controls div{display:flex;gap:5px}
.dr .controls button{height:76px;touch-action:none;font-size:clamp(10px,2.6vw,15px);padding:6px;width:clamp(54px,16vw,92px);border-radius:18px}
.dr .controls button:active{background:#ffce69;color:black}
.dr .controls .steer{width:37%;max-width:270px;position:relative;background:#141727dd}
.dr .controls .gas{position:relative}
.dr .controls .gas:active:after{content:'';position:absolute;bottom:7%;right:5px;width:4px;height:86%;border-radius:3px;background:linear-gradient(to top,#fff var(--gas-level,100%),#43181866 var(--gas-level,100%))}
.dr .steer:after{content:'';position:absolute;bottom:7px;left:clamp(8%,var(--pct,50%),92%);transform:translateX(-50%);width:16px;height:5px;background:orange;border-radius:10px}
.dr .end{position:absolute;right:12px;top:180px}
.dr .modal{top:50%;transform:translate(-50%,-50%);display:grid;gap:12px;width:min(90%,360px);background:#131520f7;box-shadow:0 0 0 200vmax #06081777}
.dr h2{margin:6px 0;font-size:27px;font-style:italic}
.dr .error{top:65px;z-index:5}
@media(min-aspect-ratio: 6/5){.dr.garage .scene{height:100%;right:40%}.dr.garage header{right:40%}.dr section,.dr footer{left:60%;padding:12px}.dr section{top:0}.dr .controls button{height:60px}.dr .meter{bottom:18px}.dr .controls .steer{width:23%}.dr .hint{top:22%}}
@media(max-height:530px){.dr .meter{bottom:85px;padding:4px 9px}.dr .hint{padding:6px;top:19%;width:53%}.dr .hint p{margin:3px}.dr .end{display:none}.dr .controls button{height:55px}}

.dr .job{display:flex;align-items:center;justify-content:space-between;text-align:left;width:100%;margin:5px 0}
.dr .job small,.dr .lot small{margin:3px 0 0}
.dr .lot button.active{outline:2px solid #deff49;background:#30391c}
.dr .lot button{padding:12px}
.dr .lot button:first-child:nth-last-child(3){grid-column:1/-1}
.dr button.go:disabled{background:#353742;color:#ddd}

.dr .places{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin-bottom:10px}
.dr .places button[aria-pressed=false]{border-color:#ffffff20}.dr .places button{padding:0 0 6px;overflow:hidden;background:#151b26;line-height:1.2;transition:border-color .2s,background .2s}
.dr .places svg{display:block;width:100%;height:clamp(40px,7vh,73px);margin-bottom:7px}
.dr .places strong{font-size:clamp(11px,3.3vw,16px)}
.dr .places small{font-size:10px;color:#c4c8d5;letter-spacing:0}
.dr .places button[aria-pressed=true]:hover,.dr .places button[aria-pressed=true]{border-color:#78ffd1;background:#123832;box-shadow:inset 0 0 0 1px #78ffd1}
.dr .record{display:flex;justify-content:space-between;align-items:center;font-size:12px;color:#d7d8df;margin:4px 0 12px;gap:8px}
.dr .summary{display:grid;grid-template-columns:1fr 1fr;gap:6px;font-weight:800;font-variant-numeric:tabular-nums}
.dr .summary div{background:#ffffff0a;padding:7px;border-radius:9px}
.dr .modal{z-index:4;max-height:95%;overflow-y:auto;overscroll-behavior:contain}
.dr .meter{font-variant-numeric:tabular-nums;overflow:hidden;bottom:106px;background:linear-gradient(125deg,#07131cec,#16172de8);padding:7px 13px;min-width:211px;pointer-events:none}
.dr .dash{display:flex;align-items:center;gap:13px;justify-content:space-between;margin-bottom:2px}
.dr .dash strong{border-radius:6px;background:#83ffd4;color:#142429;padding:3px 8px;font-size:17px}
.dr .dash b{font-size:26px;line-height:1}
.dr .dash span,.dr .revs{font-size:10px;color:#e4e6f1;font-weight:700}
.dr .revs{width:70px;text-align:right}
.dr .revs>div{background:#ffffff36;margin-top:4px}
.dr [data-hud=revbar],.dr [data-hud=bank]{height:4px;transform-origin:left;transform:scaleX(0);background:#7fffd9}
.dr [data-hud=bank]{position:absolute;bottom:0;left:0;width:100%;height:3px;background:#ff9752}
.dr .meter em{margin:0;font-size:13px}
.dr .mission{position:absolute;top:80px;left:50%;transform:translateX(-50%);width:min(38%,210px);font-weight:700;text-align:center;font-size:clamp(11px,3vw,14px);padding:6px;border-radius:12px;background:#0c1221d9;pointer-events:none;font-variant-numeric:tabular-nums}
.dr .mission small{font-size:10px;letter-spacing:1px}
.dr .feed{top:calc(80px + 8%);padding:6px 10px;pointer-events:none;font-size:13px;white-space:nowrap}
.dr .hud:has(.modal) .controls,.dr .hud:has(.modal) .tools,.dr .hud:has(.modal) header{pointer-events:none}
@media(min-aspect-ratio:6/5){.dr .meter{bottom:12px}.dr .controls button{width:clamp(50px,9vw,92px)}.dr .controls .steer{width:26%}}
@media(max-height:560px){.dr .hint{top:23%;width:55%;padding:8px}.dr .hint p{display:none}.dr .mission{top:9px;left:25%;width:25%;font-size:11px;z-index:2}.dr .mission small{font-size:9px}.dr .feed{top:67px}.dr .map{top:70px;width:min(19vw,28vh);height:28vh}.dr .meter{padding:6px 9px;min-width:175px}.dr .dash{gap:6px}.dr .dash b{font-size:19px}.dr .dash strong{font-size:13px}.dr .meter em{font-size:11px}.dr .modal{gap:6px}.dr .tools{top:67px}}
@media(max-width:580px) and (max-height:690px){.dr .mission{top:72px;left:50%;width:37%}.dr .hint{top:34%;padding:6px}.dr .hint p{display:none}.dr .meter{bottom:90px}.dr .controls button{height:60px}.dr .feed{top:25%}}
`
