import { chromium } from "@playwright/test";
import assert from "node:assert/strict";

const browser = await chromium.launch({channel:"chrome",headless:true,args:["--enable-unsafe-swiftshader"]});
try {
  const mobile=process.argv.includes("--mobile");
  const page=await browser.newPage(mobile?{viewport:{width:340,height:480},isMobile:true,hasTouch:true}:{});
  const errors=[];
  page.on("pageerror", e=>errors.push(e.message));
  let trafficTiles=0;
  page.on("response", r=>{
    if(r.url().includes("/api/traffic?") && r.url().includes("tile=") && r.ok()) trafficTiles++;
  });
  for(const [topic,expected] of [["mưa",/mm\/15 phút/],["không khí ô nhiễm",/AQI Mỹ \d/],["ngập lụt",/phản ánh ngập/],["kẹt xe",/Bản đồ chính ghi nhận/]]){
    const question="Từ Hòa Xuân đến 120 Hoàng Minh Thảo có chỗ nào "+topic+" không?";
    if(mobile){
      await page.goto("about:blank");
      await page.goto("http://localhost:4501/chat/report?embed=mobile#"+encodeURIComponent(question),{waitUntil:"domcontentloaded"});
    } else {
      await page.goto("http://localhost:4501/chat",{waitUntil:"domcontentloaded"});
      await page.locator("input[type=text]").fill(question);
      await page.getByRole("button",{name:"Gửi",exact:true}).click();
    }
    try {
      await page.locator(".maplibregl-marker").first().waitFor({timeout:40000});
      await page.getByText(expected).first().waitFor({timeout:18000});
      if(topic==="kẹt xe") {
        for(let i=0;i<20 && !trafficTiles;i++)await page.waitForTimeout(500);
        assert.ok(trafficTiles>0,"No traffic tiles");
      }
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      console.log(topic,await page.locator(".maplibregl-marker").count(),"markers");
    } catch(e) {
      console.error(errors,(await page.locator("body").innerText()).slice(-550));
      throw e;
    }
  }
  assert.deepEqual(errors,[]);
} finally {await browser.close()}
