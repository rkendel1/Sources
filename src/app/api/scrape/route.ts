import { NextRequest, NextResponse } from 'next/server';

export interface Company {
  name: string;
  description: string;
  founders: string[];
  batch: string;
  website?: string;
  linkedinUrl?: string;
  founderEmails?: string[];
  logo?: string;
  slug?: string; // For building YC profile URLs
  detailsAvailable?: boolean; // Flag to show if we can fetch more details
  detailedFounders?: FounderDetails[]; // Detailed founder information
  accelerator?: 'yc' | 'a16z'; // Which accelerator this company is from
  location?: string; // City, State/Country
  teamSize?: number; // Number of employees
  foundedYear?: number; // Year founded
  industry?: string; // Primary industry
  industries?: string[]; // Industry tags
  cohort?: string; // Cohort/batch identifier
}

export interface FounderDetails {
  name: string;
  title?: string;
  bio?: string;
  linkedinUrl?: string;
  email?: string;
  twitterUrl?: string;
}

// a16z Speedrun API interfaces
export interface A16zRoot {
  count: number;
  next: string;
  previous: string;
  results: A16zResult[];
}

export interface A16zResult {
  id: string;
  slug: string;
  name: string;
  cover_image: string;
  company_list_image?: string;
  logo: string;
  demo_day_video_url: string;
  cohort: string;
  preamble: string;
  description: string;
  industries: string[];
  founded_year: number;
  team_size: number;
  country: string;
  region: string;
  state: string;
  city: string;
  website_url: string;
  github_url: string;
  x_url: string;
  linkedin_url: string;
  founder_set: A16zFounderSet[];
  galleryitem_set: A16zGalleryitemSet[];
}

export interface A16zFounderSet {
  id: string;
  first_name: string;
  last_name: string;
  slug: string;
  title: string;
  introduction: string;
  linkedin_url: string;
  profile_pic: string;
}

export interface A16zGalleryitemSet {
  id: string;
  url: string;
  content_type: string;
  content_length: number;
}

interface AlgoliaResponse {
  results: Array<{
    hits: Array<{
      id: number;
      name: string;
      slug: string;
      former_names: string[];
      small_logo_thumb_url: string;
      website: string;
      all_locations: string;
      long_description: string;
      one_liner: string;
      team_size?: number;
      industry: string;
      subindustry: string;
      launched_at: number;
      tags: string[];
      tags_highlighted: string[];
      top_company: boolean;
      isHiring: boolean;
      nonprofit: boolean;
      batch: string;
      status: string;
      industries: string[];
      regions: string[];
      stage: string;
      app_video_public: boolean;
      demo_day_video_public: boolean;
      app_answers: any;
      question_answers: boolean;
      objectID: string;
      [key: string]: any;
    }>;
    nbHits: number;
    page: number;
    nbPages: number;
    hitsPerPage: number;
    facets: any;
    exhaustiveFacetsCount: boolean;
    exhaustiveNbHits: boolean;
    exhaustiveTypo: boolean;
    exhaustive: any;
    query: string;
    params: string;
    index: string;
    renderingContent: any;
    extensions: any;
    processingTimeMS: number;
    processingTimingsMS: any;
    serverTimeMS: number;
  }>;
}

interface ScrapingFailure {
  type: 'validation' | 'network' | 'parsing' | 'algolia_error' | 'rate_limit';
  message: string;
  url?: string;
  details?: any;
  timestamp: string;
}

// Track failures for debugging
const failures: ScrapingFailure[] = [];

function logFailure(failure: Omit<ScrapingFailure, 'timestamp'>) {
  const failureWithTimestamp = {
    ...failure,
    timestamp: new Date().toISOString()
  };
  failures.push(failureWithTimestamp);
  console.error('Scraping failure:', failureWithTimestamp);
  
  // Keep only last 50 failures
  if (failures.length > 50) {
    failures.splice(0, failures.length - 50);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { url, accelerator } = await request.json();
    
    if (!url) {
      logFailure({
        type: 'validation',
        message: 'URL is required'
      });
      return NextResponse.json({ error: 'URL is required' }, { status: 400 });
    }

    // Determine accelerator from URL or explicit parameter
    const detectedAccelerator = accelerator || 
      (url.includes('ycombinator.com') ? 'yc' : 
       url.includes('speedrun.a16z.com') ? 'a16z' : null);

    if (!detectedAccelerator) {
      logFailure({
        type: 'validation',
        message: 'Unsupported accelerator URL',
        url
      });
      return NextResponse.json({ error: 'URL must be from Y Combinator or a16z Speedrun' }, { status: 400 });
    }

    console.log('Scraping URL:', url, 'Accelerator:', detectedAccelerator);

    let companies: Company[] = [];

    if (detectedAccelerator === 'yc') {
      // Extract batch information from URL - use exact format from YC
      const urlParams = new URLSearchParams(url.split('?')[1] || '');
      const batches = urlParams.getAll('batch');
      
      console.log('Extracted YC batches (exact format):', batches);

      // Use YC's actual Algolia API
      companies = await scrapeWithAlgolia(batches);
    } else if (detectedAccelerator === 'a16z') {
      // Use a16z Speedrun API
      companies = await scrapeWithA16zAPI();
    }

    console.log(`Successfully scraped ${companies.length} companies using ${detectedAccelerator} API`);

    // Check if client wants progress updates
    const urlParams = new URLSearchParams(url.split('?')[1] || '');
    const enableProgress = urlParams.get('progress') === 'true';

    if (enableProgress) {
      // Return streaming response with progress updates
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          try {
            // Send initial progress
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({
              type: 'progress',
              stage: 'companies',
              completed: companies.length,
              total: companies.length,
              message: `Found ${companies.length} companies, now fetching founder details...`
            })}\n\n`));

            // Auto-fetch all company details with progress updates (only for YC companies that need scraping)
            let companiesWithDetails = companies;
            if (detectedAccelerator === 'yc') {
              companiesWithDetails = await fetchAllCompanyDetailsWithProgress(companies, (progress) => {
                controller.enqueue(encoder.encode(`data: ${JSON.stringify({
                  type: 'progress',
                  stage: 'details',
                  completed: progress.completed,
                  total: progress.total,
                  currentCompany: progress.currentCompany,
                  message: progress.message
                })}\n\n`));
              });
            }

            // Send final result
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({
              type: 'complete',
              companies: companiesWithDetails,
              count: companiesWithDetails.length,
              message: `Successfully scraped ${companiesWithDetails.length} companies with founder details`,
              debug: {
                failures: failures.slice(-5),
                approach: `${detectedAccelerator}-api-with-details-streaming`,
                accelerator: detectedAccelerator,
                timestamp: new Date().toISOString()
              }
            })}\n\n`));

            controller.close();
          } catch (error) {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({
              type: 'error',
              error: error instanceof Error ? error.message : 'Unknown error'
            })}\n\n`));
            controller.close();
          }
        }
      });

      return new Response(stream, {
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          'Connection': 'keep-alive',
        },
      });
          } else {
        // Regular response without progress (only for YC companies that need scraping)
        let companiesWithDetails = companies;
        if (detectedAccelerator === 'yc') {
          companiesWithDetails = await fetchAllCompanyDetails(companies);
        }

        return NextResponse.json({ 
          companies: companiesWithDetails,
          count: companiesWithDetails.length,
          message: `Successfully scraped ${companiesWithDetails.length} companies with founder details from ${detectedAccelerator.toUpperCase()}`,
          debug: {
            failures: failures.slice(-5),
            approach: `${detectedAccelerator}-api-with-details`,
            accelerator: detectedAccelerator,
            timestamp: new Date().toISOString()
          }
        });
      }

  } catch (error) {
    logFailure({
      type: 'network',
      message: 'Failed to scrape companies',
      details: error instanceof Error ? error.message : 'Unknown error'
    });
    
    console.error('Scraping error:', error);
    return NextResponse.json({ 
      error: 'Failed to scrape companies', 
      details: error instanceof Error ? error.message : 'Unknown error',
      debug: {
        failures: failures.slice(-5),
        approach: 'algolia-api-failed'
      }
    }, { status: 500 });
  }
}

async function scrapeWithAlgolia(batches: string[]): Promise<Company[]> {
  try {
    // YC's Algolia configuration - extracted from the network request you found
    const ALGOLIA_APP_ID = '45BWZJ1SGC';
    const ALGOLIA_API_KEY = 'MjBjYjRiMzY0NzdhZWY0NjExY2NhZjYxMGIxYjc2MTAwNWFkNTkwNTc4NjgxYjU0YzFhYTY2ZGQ5OGY5NDMxZnJlc3RyaWN0SW5kaWNlcz0lNUIlMjJZQ0NvbXBhbnlfcHJvZHVjdGlvbiUyMiUyQyUyMllDQ29tcGFueV9CeV9MYXVuY2hfRGF0ZV9wcm9kdWN0aW9uJTIyJTVEJnRhZ0ZpbHRlcnM9JTVCJTIyeWNkY19wdWJsaWMlMjIlNUQmYW5hbHl0aWNzVGFncz0lNUIlMjJ5Y2RjJTIyJTVE';
    const ALGOLIA_INDEX = 'YCCompany_production';
    
    // Build proper Algolia requests with batch filtering
    const requests = batches.length > 0 
      ? batches.map(batch => ({
          indexName: ALGOLIA_INDEX,
          params: `query=&facetFilters=${encodeURIComponent(JSON.stringify([`batch:${batch}`]))}&tagFilters=${encodeURIComponent(JSON.stringify(['ycdc_public']))}&hitsPerPage=1000&page=0`
        }))
      : [{
          indexName: ALGOLIA_INDEX,
          params: `query=&tagFilters=${encodeURIComponent(JSON.stringify(['ycdc_public']))}&hitsPerPage=100&page=0`
        }];
    
    console.log('Algolia requests with proper batch filtering:', requests.map(r => r.params));

    console.log('Algolia requests:', requests);

    // Make the request to Algolia
    const algoliaUrl = `https://${ALGOLIA_APP_ID}-dsn.algolia.net/1/indexes/*/queries`;
    
    const response = await fetch(algoliaUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Algolia-API-Key': ALGOLIA_API_KEY,
        'X-Algolia-Application-Id': ALGOLIA_APP_ID,
        'X-Algolia-Agent': 'Algolia for JavaScript (3.35.1); Browser; JS Helper (3.16.1)',
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
      },
      body: JSON.stringify({
        requests
      })
    });

    if (!response.ok) {
      const errorBody = await response.text();
      console.error('Algolia API Error Details:', {
        status: response.status,
        statusText: response.statusText,
        body: errorBody,
        url: algoliaUrl,
        requests: requests
      });
      throw new Error(`Algolia API error: ${response.status} ${response.statusText} - ${errorBody}`);
    }

    const data: AlgoliaResponse = await response.json();
    console.log(`Algolia returned ${data.results.length} result sets`);

    // Process all results from all batches
    const allCompanies: Company[] = [];
    
    for (const result of data.results) {
      console.log(`Processing ${result.hits.length} companies from result set`);
      
      for (const hit of result.hits) {
        try {
                        const company: Company = {
                name: hit.name || 'Unknown Company',
                description: hit.one_liner || hit.long_description || '',
                founders: [], // Will be populated by scraping individual pages
                batch: hit.batch || '',
                website: hit.website || '',
                linkedinUrl: '', // Will be populated from individual pages
                founderEmails: [], // Will be populated from individual pages
                logo: hit.small_logo_thumb_url || '',
                slug: hit.slug || '', // For building YC profile URLs
                detailsAvailable: Boolean(hit.slug), // Can fetch details if we have a slug
                accelerator: 'yc',
                location: hit.all_locations || '',
                teamSize: hit.team_size || undefined,
                industry: hit.industry || '',
                industries: hit.industries || []
              };
          
          // Only add companies with valid names
          if (company.name && company.name !== 'Unknown Company') {
            allCompanies.push(company);
          }
        } catch (error) {
          console.error('Error processing company hit:', error);
        }
      }
    }

    // Remove duplicates based on company name (filtering already done by Algolia)
    const uniqueCompanies = allCompanies.filter((company, index, self) => 
      index === self.findIndex(c => c.name.toLowerCase() === company.name.toLowerCase())
    );

    console.log(`Processed ${uniqueCompanies.length} unique companies from Algolia`);
    return uniqueCompanies;

  } catch (error) {
    logFailure({
      type: 'algolia_error',
      message: 'Failed to fetch from Algolia API',
      details: error instanceof Error ? error.message : 'Unknown error'
    });
    
    console.error('Algolia scraping error:', error);
    
    // Return empty array instead of mock data since we expect this to work
    return [];
  }
}

async function scrapeWithA16zAPI(): Promise<Company[]> {
  try {
    console.log('Fetching companies from a16z Speedrun API...');
    
    const companies: Company[] = [];
    let offset = 0;
    const limit = 100; // Fetch in batches
    let hasMore = true;

    while (hasMore) {
      const apiUrl = `https://speedrun.a16z.com/api/companies/companyparams?offset=${offset}&limit=${limit}&team_size_min=1&ordering=name`;
      
      console.log(`Fetching a16z companies: offset=${offset}, limit=${limit}`);
      
      const response = await fetch(apiUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
          'Accept': 'application/json',
          'Referer': 'https://speedrun.a16z.com/companies',
        }
      });

      if (!response.ok) {
        throw new Error(`a16z API error: ${response.status} ${response.statusText}`);
      }

      const data: A16zRoot = await response.json();
      
      console.log(`Retrieved ${data.results.length} companies from a16z API`);

      for (const company of data.results) {
        try {
          // Map a16z data to our Company interface
          const mappedCompany: Company = {
            name: company.name || 'Unknown Company',
            description: company.preamble || company.description || '',
            founders: company.founder_set.map(f => `${f.first_name} ${f.last_name}`.trim()),
            batch: company.cohort || 'Unknown Cohort',
            website: company.website_url || '',
            linkedinUrl: company.linkedin_url || '',
            founderEmails: [], // Emails not available in a16z API
            logo: company.logo || company.company_list_image || '',
            slug: company.slug || '',
            detailsAvailable: true, // We already have founder details from API
            accelerator: 'a16z',
            location: `${company.city}, ${company.state || company.country}`.replace(', ', ' ').trim(),
            teamSize: company.team_size || undefined,
            foundedYear: company.founded_year || undefined,
            industry: company.industries?.[0] || '', // Use first industry as primary
            industries: company.industries || [],
            cohort: company.cohort,
            detailedFounders: company.founder_set.map(founder => ({
              name: `${founder.first_name} ${founder.last_name}`.trim(),
              title: founder.title || 'Founder',
              bio: founder.introduction || '',
              linkedinUrl: founder.linkedin_url || '',
              email: '', // Not available in a16z API
              twitterUrl: '' // Not available in a16z API (company has x_url but not individual founders)
            }))
          };

          if (mappedCompany.name && mappedCompany.name !== 'Unknown Company') {
            companies.push(mappedCompany);
          }
        } catch (error) {
          console.error('Error processing a16z company:', error);
        }
      }

      // Check if there are more results
      hasMore = data.next !== null && data.results.length === limit;
      offset += limit;

      // Safety limit to prevent infinite loops
      if (offset > 10000) {
        console.warn('Reached safety limit for a16z API pagination');
        break;
      }
    }

    console.log(`Successfully processed ${companies.length} companies from a16z`);
    return companies;

  } catch (error) {
    logFailure({
      type: 'network',
      message: 'Failed to fetch from a16z Speedrun API',
      details: error instanceof Error ? error.message : 'Unknown error'
    });
    console.error('a16z API scraping error:', error);
    return [];
  }
}

async function scrapeCompanyDetails(slug: string): Promise<FounderDetails[]> {
  try {
    const companyUrl = `https://www.ycombinator.com/companies/${slug}`;
    console.log(`Scraping company details from: ${companyUrl}`);
    
    const response = await fetch(companyUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.5',
        'Cache-Control': 'no-cache',
      }
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const html = await response.text();
    
    // Look for React props in script tags that contain founder information
    const founders: FounderDetails[] = [];
    
    // Try to find JSON data in script tags
    const scriptMatches = html.match(/<script[^>]*>([\s\S]*?)<\/script>/g) || [];
    
    for (const script of scriptMatches) {
      try {
        // Look for founders data in various possible formats
        const founderPatterns = [
          /"founders?":\s*\[([\s\S]*?)\]/gi,
          /"team":\s*\[([\s\S]*?)\]/gi,
          /"people":\s*\[([\s\S]*?)\]/gi
        ];
        
        for (const pattern of founderPatterns) {
          const matches = script.match(pattern);
          if (matches) {
            for (const match of matches) {
              try {
                // Extract just the array part
                const arrayMatch = match.match(/\[([\s\S]*?)\]/);
                if (arrayMatch) {
                  const foundersArray = JSON.parse(`[${arrayMatch[1]}]`);
                  
                  foundersArray.forEach((founder: any) => {
                    if (founder && typeof founder === 'object') {
                      founders.push({
                        name: founder.name || founder.full_name || '',
                        title: founder.title || founder.role || '',
                        bio: founder.bio || founder.description || '',
                        linkedinUrl: founder.linkedin_url || founder.linkedin || '',
                        email: founder.email || '',
                        twitterUrl: founder.twitter_url || founder.twitter || ''
                      });
                    }
                  });
                }
              } catch (parseError) {
                // Continue trying other patterns
              }
            }
          }
        }
        
        // Also try to find data-page props (common in React apps)
        const dataPageMatch = script.match(/data-page="([^"]*?)"/);
        if (dataPageMatch) {
          try {
            const pageData = JSON.parse(dataPageMatch[1].replace(/&quot;/g, '"'));
            if (pageData.props && pageData.props.founders) {
              pageData.props.founders.forEach((founder: any) => {
                founders.push({
                  name: founder.name || '',
                  title: founder.title || '',
                  bio: founder.bio || '',
                  linkedinUrl: founder.linkedin_url || '',
                  email: founder.email || '',
                  twitterUrl: founder.twitter_url || ''
                });
              });
            }
          } catch (parseError) {
            // Continue
          }
        }
      } catch (error) {
        // Continue with next script
      }
    }

    // If no founders found in JSON, try parsing HTML directly
    if (founders.length === 0) {
      // Look for founder names in common HTML patterns
      const namePatterns = [
        /<h[1-6][^>]*>(.*?founder.*?)<\/h[1-6]>/gi,
        /<div[^>]*class="[^"]*founder[^"]*"[^>]*>(.*?)<\/div>/gi,
        /<span[^>]*class="[^"]*name[^"]*"[^>]*>(.*?)<\/span>/gi
      ];
      
      for (const pattern of namePatterns) {
        const matches = html.match(pattern);
        if (matches) {
          matches.forEach(match => {
            const nameMatch = match.match(/>([^<]+)</);
            if (nameMatch && nameMatch[1].trim()) {
              const name = nameMatch[1].trim();
              // Avoid adding generic text
              if (name.length > 2 && !name.toLowerCase().includes('founder') && !name.toLowerCase().includes('team')) {
                founders.push({
                  name: name,
                  title: 'Founder',
                  bio: '',
                  linkedinUrl: '',
                  email: '',
                  twitterUrl: ''
                });
              }
            }
          });
        }
      }
    }

    // Remove duplicates
    const uniqueFounders = founders.filter((founder, index, self) => 
      index === self.findIndex(f => f.name.toLowerCase() === founder.name.toLowerCase())
    );

    console.log(`Found ${uniqueFounders.length} founders for ${slug}`);
    return uniqueFounders;

  } catch (error) {
    logFailure({
      type: 'parsing',
      message: `Failed to scrape company details for ${slug}`,
      details: error instanceof Error ? error.message : 'Unknown error'
    });
    
    console.error(`Error scraping company details for ${slug}:`, error);
    return [];
  }
}

interface ProgressCallback {
  (progress: {
    completed: number;
    total: number;
    currentCompany?: string;
    message: string;
  }): void;
}

async function fetchAllCompanyDetails(companies: Company[]): Promise<Company[]> {
  return fetchAllCompanyDetailsWithProgress(companies);
}

async function fetchAllCompanyDetailsWithProgress(
  companies: Company[], 
  onProgress?: ProgressCallback
): Promise<Company[]> {
  console.log(`Starting to fetch details for ${companies.length} companies...`);
  
  // Import the scraping function once
  const { scrapeCompanyDetails } = await import('../company-details/route');
  
  // Configurable concurrency - can be increased for faster processing
  // But be careful of rate limiting!
  const maxConcurrency = Math.min(12, Math.max(4, Math.ceil(companies.length / 20))); // Dynamic: 4-12 based on company count
  const delayBetweenBatches = companies.length > 100 ? 50 : 100; // Shorter delay for larger batches
  
  console.log(`Using ${maxConcurrency} concurrent requests with ${delayBetweenBatches}ms batch delay`);
  
  const results: Company[] = new Array(companies.length);
  let completedCount = 0;
  
  // Process companies in parallel batches
  for (let i = 0; i < companies.length; i += maxConcurrency) {
    const batch = companies.slice(i, i + maxConcurrency);
    const batchNumber = Math.floor(i / maxConcurrency) + 1;
    const totalBatches = Math.ceil(companies.length / maxConcurrency);
    
    console.log(`Processing batch ${batchNumber}/${totalBatches} (companies ${i + 1}-${Math.min(i + maxConcurrency, companies.length)})`);
    
    // Report progress
    if (onProgress) {
      onProgress({
        completed: completedCount,
        total: companies.length,
        message: `Processing batch ${batchNumber}/${totalBatches}...`
      });
    }
    
    // Process this batch in parallel
    const batchPromises = batch.map(async (company, batchIndex) => {
      const actualIndex = i + batchIndex;
      
      try {
        if (company.slug && company.detailsAvailable) {
          console.log(`Fetching details for ${company.name} (${actualIndex + 1}/${companies.length})`);
          
          // Report current company being processed
          if (onProgress) {
            onProgress({
              completed: completedCount,
              total: companies.length,
              currentCompany: company.name,
              message: `Fetching details for ${company.name}...`
            });
          }
          
          const founderDetails = await scrapeCompanyDetails(company.slug);
          
          if (founderDetails.length > 0) {
            return {
              ...company,
              founders: founderDetails.map(f => f.name),
              founderEmails: founderDetails.map(f => f.email).filter((email): email is string => Boolean(email)),
              linkedinUrl: founderDetails.find(f => f.linkedinUrl)?.linkedinUrl || '',
              detailedFounders: founderDetails
            };
          }
        }
        return company;
      } catch (error) {
        console.error(`Error fetching details for ${company.name}:`, error);
        return company;
      }
    });
    
    // Wait for this batch to complete
    const batchResults = await Promise.all(batchPromises);
    
    // Store results in the correct positions
    batchResults.forEach((result, batchIndex) => {
      results[i + batchIndex] = result;
    });
    
    // Update progress
    completedCount += batch.length;
    
    if (onProgress) {
      onProgress({
        completed: completedCount,
        total: companies.length,
        message: `Completed ${completedCount}/${companies.length} companies`
      });
    }
    
    // Small delay between batches to be respectful to the server
    if (i + maxConcurrency < companies.length) {
      await new Promise(resolve => setTimeout(resolve, delayBetweenBatches));
    }
  }
  
  const detailsFetched = results.filter(c => c.founders && c.founders.length > 0).length;
  console.log(`Completed fetching details. ${detailsFetched}/${companies.length} companies have founder information.`);
  
  return results;
}

// Endpoint to get recent failures for debugging
export async function GET() {
  return NextResponse.json({
    failures: failures.slice(-10),
    totalFailures: failures.length,
    message: 'Recent scraping failures for debugging'
  });
}