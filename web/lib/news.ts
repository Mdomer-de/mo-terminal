// The stories of the News page, newest first: dates, our own words and the sources they were
// checked against. No figures here: every number on the page is calculated from the prices
// (./quant/news.ts). Wording: what happened during the story, never that it caused a move.

export interface KeyDate {
  date: string;
  text: string;
}

export interface Source {
  label: string;
  url: string;
}

export interface Story {
  id: string;
  name: string;
  /** For buttons and small charts. */
  short: string;
  text: string;
  /** Last close before the news: the day the portfolio is bought. */
  from: string;
  /** Last day of the story. */
  to: string;
  dates: readonly KeyDate[];
  sources: readonly Source[];
}

export const STORIES: readonly Story[] = [
  {
    id: "nvidia-2026",
    name: "Nvidia’s November crisis",
    short: "Nvidia",
    text: "Nvidia’s board opened an investigation, and the resignation of CEO Jensen Huang was announced four days later. The next week, media reported that the US market regulator, the SEC, was looking into the company’s accounting. On 23 November, Nvidia announced his return.",
    from: "2026-11-06",
    to: "2026-11-20",
    dates: [
      { date: "2026-11-08", text: "Nvidia’s board opens an investigation" },
      { date: "2026-11-12", text: "The resignation of CEO Jensen Huang is announced" },
      { date: "2026-11-20", text: "Media report an SEC investigation into Nvidia’s accounting" },
      { date: "2026-11-23", text: "His return is announced" },
    ],
    sources: [
      { label: "Nvidia press release, 12 November 2026 (SEC)", url: "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000082/nvidiaannouncesceotransiti.htm" },
      { label: "Nvidia press release, 23 November 2026 (SEC)", url: "https://www.sec.gov/Archives/edgar/data/0001045810/000104581026000090/nov23pressrelease.htm" },
      { label: "Nvidia quarterly report to 25 October 2026 (SEC)", url: "https://www.sec.gov/Archives/edgar/data/0001045810/000104581026000101/nvda-20261025.htm" },
      { label: "Reuters report, 20 November 2026 (Euronext)", url: "https://live.euronext.com/en/financial-news/nvidias-accounting-focus-us-sec-investigation-sources-say" },
    ],
  },
  {
    id: "iran-2026",
    name: "The first month of the Iran war",
    short: "Iran war",
    text: "The United States and Israel struck Iran on Saturday, 28 February 2026. A two-week ceasefire followed on 7 April, and 8 April was the first full trading day after it. The conflict is still going on.",
    from: "2026-02-27",
    to: "2026-03-30",
    dates: [
      { date: "2026-02-28", text: "The United States and Israel strike Iran" },
      { date: "2026-04-07", text: "A two-week ceasefire" },
    ],
    sources: [{ label: "Council on Foreign Relations, Global Conflict Tracker", url: "https://www.cfr.org/global-conflict-tracker/conflict/confrontation-between-united-states-and-iran" }],
  },
  {
    id: "tariffs-2025",
    name: "Trump’s tariffs",
    short: "Tariffs",
    text: "On 2 April 2025, President Trump announced new US tariffs on imports from most of the world. On 9 April he paused the higher rates for most countries for 90 days. Both times the European markets had already closed.",
    from: "2025-04-02",
    to: "2025-04-08",
    dates: [
      { date: "2025-04-02", text: "The tariffs are announced, after the European close" },
      { date: "2025-04-09", text: "A 90-day pause for most countries, after the European close" },
    ],
    sources: [
      { label: "White House, Executive Order 14257", url: "https://www.whitehouse.gov/presidential-actions/2025/04/regulating-imports-with-a-reciprocal-tariff-to-rectify-trade-practices-that-contribute-to-large-and-persistent-annual-united-states-goods-trade-deficits/" },
      { label: "White House, Executive Order 14266", url: "https://www.whitehouse.gov/presidential-actions/2025/04/modifying-reciprocal-tariff-rates-to-reflect-trading-partner-retaliation-and-alignment/" },
    ],
  },
  {
    id: "germany-2025",
    name: "Germany’s spending plan",
    short: "German plan",
    text: "On the evening of 4 March 2025, the parties in talks to form Germany’s next government announced a €500 billion fund for infrastructure and looser debt rules for defence.",
    from: "2025-03-04",
    to: "2025-03-05",
    dates: [{ date: "2025-03-04", text: "The plan is announced, after the European close" }],
    sources: [{ label: "Euronews, 4 March 2025", url: "https://www.euronews.com/my-europe/2025/03/04/cdus-friedrich-merz-secures-billion-euro-deal-for-germanys-military-and-infrastructure" }],
  },
  {
    id: "deepseek-2025",
    name: "The DeepSeek shock",
    short: "DeepSeek",
    text: "DeepSeek, a Chinese company, had presented an AI model that was said to cost far less than its rivals. On Monday, 27 January 2025, investors asked whether the large sums being spent on AI were still needed.",
    from: "2025-01-24",
    to: "2025-01-27",
    dates: [{ date: "2025-01-27", text: "Shares of AI companies fall" }],
    sources: [{ label: "TechCrunch, 27 January 2025", url: "https://techcrunch.com/2025/01/27/nvidia-drops-600bn-off-its-market-cap-amid-the-rise-of-deepseek" }],
  },
  {
    id: "august-2024",
    name: "The August 2024 crash",
    short: "August 2024",
    text: "Weak US jobs figures raised fears of a recession. Japan’s central bank had just raised its interest rate, and investors were paying back money they had borrowed in yen.",
    from: "2024-07-31",
    to: "2024-08-05",
    dates: [
      { date: "2024-07-31", text: "Japan’s central bank raises its interest rate" },
      { date: "2024-08-05", text: "Share prices fall around the world" },
    ],
    sources: [
      { label: "Fortune, 5 August 2024", url: "https://fortune.com/2024/08/05/5-reasons-stocks-down-global-stock-market-rout/" },
      { label: "Bank of Japan, 31 July 2024", url: "https://www.boj.or.jp/en/mopo/mpmdeci/state_2024/k240731a.htm" },
    ],
  },
];

/** The first day any story needs a price for. */
export const EARLIEST_STORY = STORIES[STORIES.length - 1].from;
