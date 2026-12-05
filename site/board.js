const meteoUrl = "https://api.open-meteo.com/v1/forecast?latitude=22.386&longitude=113.964&timezone=Asia%2FHong_Kong&hourly=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&forecast_days=3";
const weather = {
  50:"陽光充沛",51:"間有陽光",52:"短暫陽光",53:"間有陽光，有幾陣驟雨",54:"短暫陽光，有驟雨",
  60:"多雲",62:"小雨",63:"中雨或以上",76:"大致多雲",77:"天色大致良好"
};
for (let moon=70; moon<=75; moon++) {
  weather[moon]="天色良好";
  weather[moon*10+1]="大致多雲";
  weather[moon*10+2]="天色大致良好";
}
const wmo = {0:"天晴",1:"大致天晴",2:"部分時間多雲",3:"多雲",45:"有霧",48:"有霧",51:"微細雨",53:"毛毛雨",55:"密毛毛雨",61:"小雨",63:"中雨",65:"大雨",80:"幾陣驟雨",81:"驟雨",82:"大驟雨",95:"雷暴",96:"雷暴伴冰雹",99:"雷暴伴冰雹"};
function hkDate(time) { return new Date(time + 8*3600000).toISOString(); }
function range(values) {
  const numbers=values.filter(Number.isFinite).map(Math.round);
  if (!numbers.length) return "—";
  const low=Math.min(...numbers), high=Math.max(...numbers);
  return (low===high ? low : low+"–"+high)+"°";
}

async function getJson(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(url, {signal: controller.signal, cache: "no-store"});
    if (!response.ok) throw Error("feed unavailable");
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}
async function forecast(day,now) {
  try {
    const feed=await getJson("./tuen-mun.json");
    const stamp=String(feed.LastModified);
    const published=Date.parse(stamp.replace(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)$/, "$1-$2-$3T$4:$5:$6+08:00"));
    const daily=feed.DailyForecast.find(d=>String(d.ForecastDate)===day);
    const hours=feed.HourlyWeatherForecast.filter(r=>String(r.ForecastHour).slice(0,8)===day);
    if (feed.StationCode!=="TUN" || !daily || !hours.length || !Number.isFinite(published) || now-published>86400000) throw Error("missing forecast");
    const rain=String(daily.ForecastChanceOfRain);
    return {source:"香港天文台",link:"https://maps.weather.gov.hk/ocf/help_uc.html",stamp:"資料更新 "+stamp.slice(4,6)+"/"+stamp.slice(6,8)+" "+stamp.slice(8,10)+":"+stamp.slice(10,12),
      temp:range([daily.ForecastMinimumTemperature,daily.ForecastMaximumTemperature]),rain:/^(?:[<>])?\d{1,3}%$/.test(rain)?rain.replace("<","少於 ").replace(">","高於 "):"",
      hours:hours.map(r=>({h:Number(String(r.ForecastHour).slice(-2)),t:r.ForecastTemperature,sky:weather[r.ForecastWeather]}))};
  } catch {
    const f=await getJson(meteoUrl);
    const date=day.slice(0,4)+"-"+day.slice(4,6)+"-"+day.slice(6,8);
    const i=f.daily.time.indexOf(date);
    if(i<0) throw Error("date unavailable");
    const hours=f.hourly.time.flatMap((t,j)=>t.startsWith(date)?[{h:Number(t.slice(11,13)),t:f.hourly.temperature_2m[j],sky:wmo[f.hourly.weather_code[j]]}]:[]);
    if (!hours.length) throw Error("missing hours");
    return {source:"Open-Meteo（後備預報）",link:"https://open-meteo.com/",stamp:"讀取時間 "+hkDate(now).slice(11,16),temp:range([f.daily.temperature_2m_min[i],f.daily.temperature_2m_max[i]]),rain:"",hours};
  }
}
const byId = id => document.getElementById(id);
const tomorrow = location.search === "?day=tomorrow";
const flip = byId("switch");
flip.href = tomorrow ? "./" : "?day=tomorrow";
flip.textContent = tomorrow ? "睇今日" : "睇聽日";
byId("title").textContent = tomorrow ? "聽日天氣" : "今日天氣";

function renderDay(data, local) {
  const hour = Number(local.slice(11,13));
  const month = Number(local.slice(5,7)), date = Number(local.slice(8,10));
  byId("date").textContent = month + "月" + date + "日　星期" + "日一二三四五六"[new Date(local).getUTCDay()];
  byId("summary").textContent = "全日 " + data.temp + "C" + (data.rain ? "　降雨機會 " + data.rain : "");
  const rows = document.createDocumentFragment();
  for (let start = 0; start < 24; start += 3) {
    const end = start + 3;
    const readings = data.hours.filter(r => r.h >= start && r.h < end);
    const skies = [...new Set(readings.map(r => r.sky).filter(Boolean))];
    const label = [start,end].map(n => String(n).padStart(2,"0")).join("–") + " 時";
    const sky = skies.join("、") || (!tomorrow && end <= hour ? "已過時段" : "暫缺");
    const row = document.createElement("tr");
    if (!tomorrow && hour >= start && hour < end) row.className = "now";
    [label,sky,range(readings.map(r => r.t))].forEach(value => {
      row.insertCell().textContent = value;
    });
    rows.appendChild(row);
  }
  const periods = byId("periods");
  periods.textContent = "";
  periods.appendChild(rows);
  byId("source").textContent = data.source;
  byId("source").href = data.link;
  byId("issued").textContent = "　" + data.stamp;
}

let busy = false;
let lastRead = "";
async function refresh() {
  if (busy) return;
  busy = true;
  const now = Date.now();
  const local = hkDate(now + (tomorrow ? 86400000 : 0));
  try {
    const data = await forecast(local.slice(0,10).replace(/-/g,""), now);
    renderDay(data, local);
    lastRead = hkDate(Date.now()).slice(11,16);
    byId("status").textContent = "本頁於 " + lastRead + " 讀取，每 15 分鐘刷新";
  } catch {
    byId("status").textContent = (lastRead ? "上次成功讀取 " + lastRead + "。 " : "") + "更新失敗，請檢查 Wi-Fi。15 分鐘後自動重試。";
  } finally {
    busy = false;
  }
}
byId("refresh").onclick = refresh;
document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
setInterval(refresh, 15 * 60 * 1000);
refresh();
