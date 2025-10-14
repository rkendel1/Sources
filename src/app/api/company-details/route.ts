import { NextRequest, NextResponse } from 'next/server';

interface FounderDetails {
  name: string;
  title?: string;
  bio?: string;
  linkedinUrl?: string;
  email?: string;
  twitterUrl?: string;
}

interface CompanyDetails {
  slug: string;
  founders: FounderDetails[];
  lastUpdated: string;
}

export async function POST(request: NextRequest) {
  try {
    const { slug } = await request.json();
    
    if (!slug) {
      return NextResponse.json({ error: 'Company slug is required' }, { status: 400 });
    }

    console.log(`Fetching details for company: ${slug}`);
    
    const founders = await scrapeCompanyDetails(slug);
    
    const details: CompanyDetails = {
      slug,
      founders,
      lastUpdated: new Date().toISOString()
    };

    return NextResponse.json(details);

  } catch (error) {
    console.error('Error fetching company details:', error);
    return NextResponse.json({ 
      error: 'Failed to fetch company details', 
      details: error instanceof Error ? error.message : 'Unknown error'
    }, { status: 500 });
  }
}

export async function scrapeCompanyDetails(slug: string): Promise<FounderDetails[]> {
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
    
    // Look for React props embedded in the HTML
    const founders: FounderDetails[] = [];
    
    // Find the data-page attribute that contains React props
    const dataPageMatch = html.match(/data-page="([^"]*?)"/);
    if (dataPageMatch) {
      try {
        // Properly decode HTML entities
        const pageDataStr = dataPageMatch[1]
          .replace(/&quot;/g, '"')
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&#39;/g, "'");
        
        const pageData = JSON.parse(pageDataStr);
        
        console.log('Found data-page props for', slug);
        
        // Extract founders from the correct path in the data-page props
        if (pageData.props?.company?.founders && Array.isArray(pageData.props.company.founders)) {
          console.log(`Found ${pageData.props.company.founders.length} founders in data-page for ${slug}`);
          
          pageData.props.company.founders.forEach((founder: any) => {
            if (founder && typeof founder === 'object') {
              const founderName = founder.full_name || founder.name || '';
              
              if (founderName && founderName.trim().length > 0) {
                // Extract social/contact info
                const twitterUrl = founder.twitter_url || founder.x_url || '';
                const linkedinUrl = founder.linkedin_url || '';
                const email = ''; // Email info not typically in public props
                
                founders.push({
                  name: founderName,
                  title: founder.title || 'Founder',
                  bio: founder.founder_bio || founder.bio || '',
                  linkedinUrl: linkedinUrl.startsWith('http') ? linkedinUrl : linkedinUrl ? `https://linkedin.com/in/${linkedinUrl.replace('@', '')}` : '',
                  email: email,
                  twitterUrl: twitterUrl.startsWith('http') ? twitterUrl : twitterUrl ? `https://twitter.com/${twitterUrl.replace('@', '')}` : ''
                });
                
                console.log(`Added founder: ${founderName} with LinkedIn: ${linkedinUrl}, Twitter: ${twitterUrl}`);
              }
            }
          });
        } else {
          console.log('No founders array found in data-page props');
        }
      } catch (parseError) {
        console.error('Error parsing data-page props:', parseError);
      }
    }

    // If no founders found in data-page, try script tags with JSON
    if (founders.length === 0) {
      const scriptMatches = html.match(/<script[^>]*>([\s\S]*?)<\/script>/g) || [];
      
      for (const script of scriptMatches) {
        // Look for founder data patterns in script content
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
                // Extract the JSON array
                const jsonMatch = match.match(/:\s*(\[[\s\S]*?\])/);
                if (jsonMatch) {
                  const foundersArray = JSON.parse(jsonMatch[1]);
                  
                  foundersArray.forEach((founder: any) => {
                    if (founder && typeof founder === 'object' && founder.name) {
                      const twitterUrl = founder.twitter_url || founder.twitter || founder.twitter_handle || 
                                       founder.x_url || founder.x || founder.x_handle || '';
                      const email = founder.email || founder.email_address || founder.contact_email || '';
                      const linkedinUrl = founder.linkedin_url || founder.linkedin || founder.linkedin_profile || '';
                      
                      founders.push({
                        name: founder.name || '',
                        title: founder.title || founder.role || 'Founder',
                        bio: founder.bio || founder.description || '',
                        linkedinUrl: linkedinUrl.startsWith('http') ? linkedinUrl : linkedinUrl ? `https://linkedin.com/in/${linkedinUrl.replace('@', '')}` : '',
                        email: email,
                        twitterUrl: twitterUrl.startsWith('http') ? twitterUrl : twitterUrl ? `https://twitter.com/${twitterUrl.replace('@', '')}` : ''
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
        
        if (founders.length > 0) break; // Found founders, no need to check more scripts
      }
    }

    // If we still don't have complete contact info, try to extract from HTML
    if (founders.length > 0) {
      await enhanceFoundersWithContactInfo(html, founders);
    }

    // Remove duplicates based on name
    const uniqueFounders = founders.filter((founder, index, self) => 
      index === self.findIndex(f => f.name.toLowerCase() === founder.name.toLowerCase()) &&
      founder.name.trim().length > 0
    );

    console.log(`Found ${uniqueFounders.length} founders for ${slug}:`, uniqueFounders.map(f => f.name));
    return uniqueFounders;

  } catch (error) {
    console.error(`Error scraping company details for ${slug}:`, error);
    return [];
  }
}

async function enhanceFoundersWithContactInfo(html: string, founders: FounderDetails[]): Promise<void> {
  // Extract all emails from the page
  const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
  const emails = html.match(emailRegex) || [];
  
  // Extract Twitter/X URLs
  const twitterRegex = /https?:\/\/(?:twitter\.com|x\.com)\/([a-zA-Z0-9_]+)/g;
  const twitterMatches = [...html.matchAll(twitterRegex)];
  
  // Extract LinkedIn URLs
  const linkedinRegex = /https?:\/\/(?:www\.)?linkedin\.com\/in\/([a-zA-Z0-9-_]+)/g;
  const linkedinMatches = [...html.matchAll(linkedinRegex)];
  
  // Try to match emails and social profiles to founders
  founders.forEach(founder => {
    // If founder doesn't have email, try to find one that might match
    if (!founder.email && emails.length > 0) {
      // Look for emails that might match the founder's name
      const nameWords = founder.name.toLowerCase().split(' ');
      const matchingEmail = emails.find(email => {
        const emailLower = email.toLowerCase();
        return nameWords.some(word => word.length > 2 && emailLower.includes(word));
      });
      
      if (matchingEmail) {
        founder.email = matchingEmail;
      } else if (emails.length === 1) {
        // If there's only one email on the page, it's likely the founder's
        founder.email = emails[0];
      }
    }
    
    // If founder doesn't have Twitter, try to find one
    if (!founder.twitterUrl && twitterMatches.length > 0) {
      const nameWords = founder.name.toLowerCase().split(' ');
      const matchingTwitter = twitterMatches.find(match => {
        const handle = match[1].toLowerCase();
        return nameWords.some(word => word.length > 2 && handle.includes(word));
      });
      
      if (matchingTwitter) {
        founder.twitterUrl = matchingTwitter[0];
      }
    }
    
    // If founder doesn't have LinkedIn, try to find one
    if (!founder.linkedinUrl && linkedinMatches.length > 0) {
      const nameWords = founder.name.toLowerCase().split(' ');
      const matchingLinkedIn = linkedinMatches.find(match => {
        const profile = match[1].toLowerCase();
        return nameWords.some(word => word.length > 2 && profile.includes(word));
      });
      
      if (matchingLinkedIn) {
        founder.linkedinUrl = matchingLinkedIn[0];
      }
    }
  });
  
  console.log(`Enhanced founder contact info. Found ${emails.length} emails, ${twitterMatches.length} Twitter profiles, ${linkedinMatches.length} LinkedIn profiles`);
}
