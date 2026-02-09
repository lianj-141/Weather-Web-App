import { useEffect, useMemo, useState } from 'react';
import './App.css';

// 这里读取你在 `.env` 里配置的 API Key。
// Vite 会把 `VITE_` 开头的环境变量注入到前端代码中。
// 例如：VITE_VISUAL_CROSSING_API_KEY=xxxx
const API_KEY = import.meta.env.VITE_VISUAL_CROSSING_API_KEY;
// 页面第一次打开时默认查询的城市。
const DEFAULT_LOCATION = 'New York';

// 把 Date 对象转成 `YYYY-MM-DD` 字符串。
// Visual Crossing 的 timeline 接口要求日期参数是这个格式。
function toDateString(date) {
  return date.toISOString().slice(0, 10);
}

// 把“时间戳秒数”转成适合展示的本地时间文本。
// 例如：`Feb 9, 03:00 PM`，用于小时列表的时间标题。
function formatHourLabel(epochSeconds) {
  return new Date(epochSeconds * 1000).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function App() {
  // query：输入框里正在编辑的文字（受控输入）。
  const [query, setQuery] = useState(DEFAULT_LOCATION);
  // location：当前“已确认查询”的地点。刷新按钮会基于它来重新请求。
  const [location, setLocation] = useState(DEFAULT_LOCATION);
  // current：当前天气卡片数据（来自 API 的 currentConditions）。
  const [current, setCurrent] = useState(null);
  // prev24：过去 24 小时的每小时天气数据。
  const [prev24, setPrev24] = useState([]);
  // next24：未来 24 小时的每小时天气数据。
  const [next24, setNext24] = useState([]);
  // loading：请求中状态。用于禁用按钮，防止重复点击。
  const [loading, setLoading] = useState(false);
  // error：展示给用户的错误信息（比如网络失败、输入为空等）。
  const [error, setError] = useState('');

  // 只在首次渲染时计算一次：是否已配置 API Key。
  // 没有 key 时直接提示，不发请求。
  const hasApiKey = useMemo(() => Boolean(API_KEY), []);

  // 核心函数：请求天气并更新页面。
  // 主流程：
  // 1. 调 API 拿到“当前 + 小时级”天气数据
  // 2. 以当前时刻为分界，把小时数据切成“过去24小时”和“未来24小时”
  // 3. 写入 state，让界面自动重渲染
  async function fetchWeather(targetLocation) {
    // 如果没配置 key，立即给出可操作的提示，避免无意义请求。
    if (!hasApiKey) {
      setError('Missing API key. Please set VITE_VISUAL_CROSSING_API_KEY in your .env file.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const now = new Date();
      // 先请求一个“前后各 24h”的总时间窗（共约 48h），
      // 再在前端精确切分，逻辑更直观、也更稳定。
      const start = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      const end = new Date(now.getTime() + 24 * 60 * 60 * 1000);

      // timeline 接口会返回：
      // - currentConditions（当前天气）
      // - days[].hours[]（按天组织的小时数据）
      // unitGroup=metric 表示使用摄氏度和 km/h。
      const url = `https://weather.visualcrossing.com/VisualCrossingWebServices/rest/services/timeline/${encodeURIComponent(
        targetLocation
      )}/${toDateString(start)}/${toDateString(end)}?unitGroup=metric&include=current,hours&key=${API_KEY}&contentType=json`;

      const response = await fetch(url);
      if (!response.ok) {
        throw new Error('Unable to fetch weather data for this location.');
      }

      const data = await response.json();
      // 当前时刻（秒级时间戳），用于当作切分点。
      const nowEpoch = Math.floor(Date.now() / 1000);
      // API 的小时数据是按天分组的，这里把它“拍平”为一个数组，
      // 后续筛选和排序会更方便。
      const hourly = (data.days || [])
        .flatMap((day) => day.hours || [])
        .filter((hour) => typeof hour.datetimeEpoch === 'number');

      // 过去 24 小时：
      // 1) 先保留“当前时刻之前”的小时
      // 2) 倒序取最近 24 条（性能和语义都清晰）
      // 3) 再改回正序，保证页面展示从早到晚
      const previousHours = hourly
        .filter((hour) => hour.datetimeEpoch < nowEpoch)
        .sort((a, b) => b.datetimeEpoch - a.datetimeEpoch)
        .slice(0, 24)
        .sort((a, b) => a.datetimeEpoch - b.datetimeEpoch);

      // 未来 24 小时：
      // 1) 保留“当前时刻及之后”的小时
      // 2) 正序排列
      // 3) 取前 24 条
      const nextHours = hourly
        .filter((hour) => hour.datetimeEpoch >= nowEpoch)
        .sort((a, b) => a.datetimeEpoch - b.datetimeEpoch)
        .slice(0, 24);

      // resolvedAddress 是 API 标准化后的地名（通常更完整）。
      // 如果没有，就回退到用户输入。
      setLocation(data.resolvedAddress || targetLocation);
      setCurrent(data.currentConditions || null);
      setPrev24(previousHours);
      setNext24(nextHours);
    } catch (err) {
      // 统一错误处理：尽量显示原生错误信息，方便排查。
      setError(err instanceof Error ? err.message : 'Unexpected error.');
    } finally {
      // 不管成功还是失败，都要结束 loading。
      setLoading(false);
    }
  }

  // 提交搜索：做最基础的“非空校验”，通过后发起请求。
  function handleSubmit(event) {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      setError('Please enter a location.');
      return;
    }
    setLocation(trimmed);
    fetchWeather(trimmed);
  }

  // 手动刷新：基于当前 location 重新请求一次数据。
  function handleRefresh() {
    fetchWeather(location);
  }

  // 首次挂载时自动加载默认城市天气。
  useEffect(() => {
    fetchWeather(DEFAULT_LOCATION);
  }, []);

  return (
    <main className="weather-app">
      <h1>Weather App</h1>

      <form className="search-form" onSubmit={handleSubmit}>
        <input
          type="text"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Enter location (e.g. London, New York)"
          aria-label="Location"
        />
        <button type="submit" disabled={loading}>
          Search
        </button>
        <button type="button" onClick={handleRefresh} disabled={loading}>
          Refresh
        </button>
      </form>

      {error && <p className="error">{error}</p>}

      {current && !error && (
        <section className="card current-card">
          <h2>Current Weather ({location})</h2>
          <div className="current-grid">
            <p>
              <span>Temperature:</span> {current.temp} °C
            </p>
            <p>
              <span>Wind Speed:</span> {current.windspeed} km/h
            </p>
            <p>
              <span>Likelihood of Rain:</span> {current.precipprob ?? 0}%
            </p>
            <p>
              <span>Conditions:</span> {current.conditions}
            </p>
          </div>
        </section>
      )}

      <section className="timeline-grid">
        <HourlySection title="Previous 24 Hours" hours={prev24} />
        <HourlySection title="Next 24 Hours" hours={next24} />
      </section>
    </main>
  );
}

function HourlySection({ title, hours }) {
  // 通用小时列表组件：
  // 通过传入 title + hours，同一套 UI 可复用于“过去24h/未来24h”。
  return (
    <section className="card">
      <h2>{title}</h2>
      {hours.length === 0 ? (
        <p className="placeholder">No hourly data available.</p>
      ) : (
        <ul className="hour-list">
          {hours.map((hour) => (
            <li key={`${title}-${hour.datetimeEpoch}`}>
              <p className="hour-time">{formatHourLabel(hour.datetimeEpoch)}</p>
              <p>{hour.temp} °C</p>
              <p>{hour.windspeed} km/h wind</p>
              <p>{hour.precipprob ?? 0}% rain</p>
              <p>{hour.conditions}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default App;
