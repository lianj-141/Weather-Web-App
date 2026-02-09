# Weather Web App (React + Vite)

Project URL: https://roadmap.sh/projects/weather-app

A weather app that uses the Visual Crossing Weather API to display:
- Current weather details (temperature, wind speed, chance of rain, conditions)
- Previous 24 hours weather
- Next 24 hours weather
- Manual refresh support

## Setup

1. Install dependencies:
```bash
npm install
```

2. Create `.env` from the example:
```bash
cp .env.example .env
```

3. Put your Visual Crossing API key in `.env`:
```env
VITE_VISUAL_CROSSING_API_KEY=your_real_key
```

4. Start development server:
```bash
npm run dev
```

## Notes
- Location can be typed in the input field and searched.
- The app fetches hourly data and splits it into previous and future 24-hour periods around current time.
