'use client';

import { useState } from 'react';
import CompanyTable from './components/CompanyTable';
import { Company } from './api/scrape/route';

export default function Home() {
  const [url, setUrl] = useState('');
  const [accelerator, setAccelerator] = useState<'yc' | 'a16z'>('yc');
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [progress, setProgress] = useState<{
    completed: number;
    total: number;
    stage: string;
    currentCompany?: string;
    message: string;
  } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!url) {
      setError('Please enter a YC companies URL');
      return;
    }

    setLoading(true);
    setError('');
    setSuccessMessage('');
    setCompanies([]);
    setProgress(null);

    try {
      // Add progress parameter to enable streaming
      const urlWithProgress = `${url}&progress=true`;
      
      const response = await fetch('/api/scrape', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ url: urlWithProgress, accelerator }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to scrape companies');
      }

      // Check if response is streaming (SSE)
      const contentType = response.headers.get('content-type');
      if (contentType?.includes('text/event-stream')) {
        // Handle Server-Sent Events for progress updates
        const reader = response.body?.getReader();
        const decoder = new TextDecoder();
        
        if (reader) {
          let buffer = '';
          
          while (true) {
            const { done, value } = await reader.read();
            
            if (done) break;
            
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n\n');
            buffer = lines.pop() || '';
            
            for (const line of lines) {
              if (line.startsWith('data: ')) {
                try {
                  const data = JSON.parse(line.slice(6));
                  
                  if (data.type === 'progress') {
                    setProgress({
                      completed: data.completed,
                      total: data.total,
                      stage: data.stage,
                      currentCompany: data.currentCompany,
                      message: data.message
                    });
                  } else if (data.type === 'complete') {
                    setCompanies(data.companies);
                    setSuccessMessage(data.message);
                    setProgress(null);
                  } else if (data.type === 'error') {
                    throw new Error(data.error);
                  }
                } catch (parseError) {
                  console.error('Error parsing SSE data:', parseError);
                }
              }
            }
          }
        }
      } else {
        // Fallback to regular JSON response
        const data = await response.json();
        setCompanies(data.companies);
        setSuccessMessage(data.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
      setProgress(null);
    } finally {
      setLoading(false);
    }
  };

  const exampleUrls = {
    yc: [
      'https://www.ycombinator.com/companies?batch=Summer%202025&batch=Spring%202025',
      'https://www.ycombinator.com/companies?batch=Winter%202025',
      'https://www.ycombinator.com/companies?batch=Summer%202025'
    ],
    a16z: [
      'https://speedrun.a16z.com/companies',
      'https://speedrun.a16z.com/companies?cohort=COHORT004',
      'https://speedrun.a16z.com/companies?cohort=COHORT003'
    ]
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100">
      <div className="container mx-auto px-4 py-8">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="flex items-center justify-center mb-4">
            <div className="text-5xl mr-3">🚀</div>
            <h1 className="text-4xl font-bold text-gray-900">YCRM</h1>
          </div>
          <p className="text-xl text-gray-600 mb-6">
            Startup Research Manager - Extract data from Y Combinator and a16z Speedrun
          </p>
        </div>

        {/* URL Input Form */}
        <div className="max-w-4xl mx-auto mb-8">
          <div className="bg-white rounded-lg shadow-md p-6">
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Accelerator Selection */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Accelerator
                </label>
                <div className="flex space-x-4">
                  <label className="flex items-center">
                    <input
                      type="radio"
                      value="yc"
                      checked={accelerator === 'yc'}
                      onChange={(e) => {
                        setAccelerator(e.target.value as 'yc' | 'a16z');
                        setUrl(''); // Clear URL when switching accelerators
                      }}
                      className="mr-2"
                      disabled={loading}
                    />
                    <span className="text-sm">Y Combinator</span>
                  </label>
                  <label className="flex items-center">
                    <input
                      type="radio"
                      value="a16z"
                      checked={accelerator === 'a16z'}
                      onChange={(e) => {
                        setAccelerator(e.target.value as 'yc' | 'a16z');
                        setUrl(''); // Clear URL when switching accelerators
                      }}
                      className="mr-2"
                      disabled={loading}
                    />
                    <span className="text-sm">a16z Speedrun</span>
                  </label>
                </div>
              </div>

              <div>
                <label htmlFor="url" className="block text-sm font-medium text-gray-700 mb-2">
                  {accelerator === 'yc' ? 'YC Companies URL' : 'a16z Speedrun URL'}
                </label>
                <div className="flex space-x-2">
                  <input
                    type="url"
                    id="url"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder={
                      accelerator === 'yc' 
                        ? "https://www.ycombinator.com/companies?batch=..."
                        : "https://speedrun.a16z.com/companies"
                    }
                    className="flex-1 px-4 py-2 text-black border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    disabled={loading}
                  />
                  <button
                    type="submit"
                    disabled={loading || !url}
                    className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors"
                  >
                    {loading ? 'Scraping...' : 'Scrape'}
                  </button>
                </div>
              </div>

              {/* Example URLs */}
              <div>
                <p className="text-sm text-gray-600 mb-2">Example URLs:</p>
                <div className="space-y-1">
                  {exampleUrls[accelerator].map((exampleUrl, index) => (
                    <button
                      key={index}
                      type="button"
                      onClick={() => setUrl(exampleUrl)}
                      className="block text-sm text-blue-600 hover:text-blue-800 underline"
                      disabled={loading}
                    >
                      {exampleUrl}
                    </button>
                  ))}
                </div>
              </div>
            </form>

            {/* Error Message */}
            {error && (
              <div className="mt-4 p-4 bg-red-50 border border-red-200 rounded-lg">
                <div className="flex">
                  <div className="text-red-500 mr-2">❌</div>
                  <div className="text-red-700">{error}</div>
                </div>
              </div>
            )}

            {/* Success Message */}
            {successMessage && (
              <div className="mt-4 p-4 bg-green-50 border border-green-200 rounded-lg">
                <div className="flex">
                  <div className="text-green-500 mr-2">✅</div>
                  <div className="text-green-700">{successMessage}</div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Loading Indicator with Progress Bar */}
        {loading && (
          <div className="max-w-4xl mx-auto mb-8">
            <div className="bg-white rounded-lg shadow-md p-6">
              {progress ? (
                <div className="space-y-4">
                  {/* Progress Bar */}
                  <div>
                    <div className="flex justify-between items-center mb-2">
                      <div className="text-sm font-medium text-gray-700">
                        {progress.stage === 'companies' ? 'Finding Companies' : 'Fetching Founder Details'}
                      </div>
                      <div className="text-sm text-gray-500">
                        {progress.completed}/{progress.total}
                      </div>
                    </div>
                    <div className="w-full bg-gray-200 rounded-full h-3">
                      <div 
                        className="bg-blue-600 h-3 rounded-full transition-all duration-300 ease-out"
                        style={{ 
                          width: `${progress.total > 0 ? (progress.completed / progress.total) * 100 : 0}%` 
                        }}
                      ></div>
                    </div>
                    <div className="text-xs text-gray-500 mt-1">
                      {Math.round((progress.completed / progress.total) * 100)}% complete
                    </div>
                  </div>
                  
                  {/* Current Status */}
                  <div className="flex items-center">
                    <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-blue-600 mr-3"></div>
                    <div className="text-gray-600">
                      <div className="font-medium">{progress.message}</div>
                      {progress.currentCompany && (
                        <div className="text-sm text-gray-500 mt-1">
                          Currently processing: {progress.currentCompany}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-center">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mr-3"></div>
                  <div className="text-gray-600">
                    <div>Starting scraping process...</div>
                    <div className="text-sm text-gray-500 mt-1">
                      Finding companies and preparing to fetch founder details
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Companies Table */}
        <div className="max-w-7xl mx-auto">
          <CompanyTable companies={companies} loading={loading} />
        </div>

        {/* Footer */}
        <footer className="mt-16 text-center text-gray-500 text-sm">
          <p>
            Built with Next.js, TypeScript, and Tailwind CSS. 
            Data sourced from Y Combinator&apos;s public company directory.
          </p>
      </footer>
      </div>
    </div>
  );
}
