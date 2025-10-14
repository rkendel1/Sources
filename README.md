# YCRM - Y Combinator Research Manager 🚀

A modern web application that extracts and displays startup data from Y Combinator batch pages. Built with Next.js, TypeScript, and Tailwind CSS.

## Features

- 🚀 **Real YC Data**: Uses YC's actual Algolia API for live company data
- 📊 **Complete Information**: Company names, descriptions, founders, batches, websites
- 📁 **CSV Export**: Download data for analysis and outreach
- 🎨 **Modern UI**: Beautiful, responsive design with loading states
- ⚡ **Lightning Fast**: Direct API access for instant results
- 🔧 **Debug Tools**: Comprehensive error tracking and failure analysis

## What Data Does It Extract?

- Company name and logo
- Business description
- Founder names
- Batch information
- Website links
- LinkedIn profiles
- Direct links to YC profiles

## Getting Started

### Prerequisites

- Node.js 18+ installed
- npm or yarn package manager

### Installation

1. Clone or download this repository
2. Install dependencies:

```bash
npm install
```

3. Start the development server:

```bash
npm run dev
```

4. Open [http://localhost:3000](http://localhost:3000) in your browser

## How to Use

1. **Enter a YC batch URL** in the input field, such as:
   - `https://www.ycombinator.com/companies?batch=W24`
   - `https://www.ycombinator.com/companies?batch=S24`
   - `https://www.ycombinator.com/companies?batch=Summer%202025&batch=Spring%202025`

2. **Click "Scrape"** to extract the company data

3. **View results** in the responsive table format

4. **Export data** as CSV using the "Export CSV" button

## Example URLs

The application works with various YC batch URLs:

- **Single batch**: `https://www.ycombinator.com/companies?batch=W24`
- **Multiple batches**: `https://www.ycombinator.com/companies?batch=Summer%202025&batch=Spring%202025`
- **Recent batches**: `https://www.ycombinator.com/companies?batch=S24`

## Technical Details

### Architecture

- **Frontend**: Next.js 15 with React 19 and TypeScript
- **Styling**: Tailwind CSS for responsive design
- **Data Source**: YC's Algolia API (45BWZJ1SGC) for real-time company data
- **API**: Next.js API routes with comprehensive error handling

### Project Structure

```
src/
├── app/
│   ├── api/scrape/route.ts      # Scraping API endpoint
│   ├── components/CompanyTable.tsx  # Data display component
│   ├── page.tsx                 # Main application page
│   ├── layout.tsx               # App layout and metadata
│   └── globals.css              # Global styles
```

### Key Components

- **Algolia API** (`/api/scrape`): Direct access to YC's Algolia search index
- **CompanyTable**: Responsive table component with CSV export
- **DebugPanel**: Real-time failure analysis and technical insights
- **Main Page**: Form input, loading states, and comprehensive error handling

## Limitations

- **API Dependency**: Relies on YC's Algolia API remaining accessible
- **Rate Limiting**: Respects API limits to avoid being blocked
- **Public Data Only**: Only shows publicly available company information
- **Batch Filtering**: Limited to YC's predefined batch parameters

## Troubleshooting

### Common Issues

1. **No companies found**: The YC page structure might have changed
2. **CORS errors**: Try different batch URLs or check your network
3. **Timeout errors**: Large batches might take longer to process

### Development

```bash
# Run development server
npm run dev

# Build for production
npm run build

# Start production server
npm start

# Run linter
npm run lint
```

## Contributing

Feel free to contribute by:
- Improving the scraping logic
- Adding new data extraction features
- Enhancing the UI/UX
- Adding tests

## Legal Notice

This tool is for research and educational purposes. Please respect Y Combinator's terms of service and rate limits. The extracted data is publicly available on YC's website.

## License

MIT License - feel free to use this project for your own purposes.
# ycrm-automation
