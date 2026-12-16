import test from "node:test";
import assert from "node:assert/strict";
import {parseReport, nearPath, samples} from "../src/app/chat/query.ts";

for(const [topic,question] of Object.entries({
  flood:"có chỗ nào ngập lụt không",
  traffic:"có chỗ nào kẹt xe hay không",
  air:"có chỗ nào không khí ô nhiểm không",
  weather:"mưa hay không"
})) test(topic,()=>{
  const q=parseReport("từ hòa xuân đến 120 hoàng minh thảo "+question+"?");
  assert.deepEqual(q.places,["hòa xuân","120 hoàng minh thảo"]);
  assert.equal(q[topic],true);
});

test("single location and ordinary chat",()=>{
  assert.deepEqual(parseReport("Thời tiết ở Đà Nẵng hôm nay?").places,["Đà Nẵng"]);
  assert.deepEqual(parseReport("Hà Nội có mưa không?").places,["Hà Nội"]);
  assert.deepEqual(parseReport("Hôm nay có mưa không?").places,[]);
  assert.equal(parseReport("Từ sân bay tới Cầu Rồng"),null);
  assert.equal(parseReport("AQI là gì?"),null);
});
test("distance to road segments and samples along a bend",()=>{
  const path=[[108,16],[108.1,16],[108.1,16.1]];
  assert.equal(nearPath([108.05,16.001],path,250),true);
  assert.equal(nearPath([108.05,16.05],path,250),false);
  for(const p of samples(path)) assert.ok(nearPath(p,path,1));
});
