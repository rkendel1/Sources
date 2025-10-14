'use client';

import React, { useState } from 'react';
import { Company } from '../api/scrape/route';

interface CompanyTableProps {
  companies: Company[];
  loading?: boolean;
}

interface FounderDetails {
  name: string;
  title?: string;
  bio?: string;
  linkedinUrl?: string;
  email?: string;
  twitterUrl?: string;
}

interface CompanyWithDetails extends Company {
  detailedFounders?: FounderDetails[];
  loadingDetails?: boolean;
}

export default function CompanyTable({ companies, loading }: CompanyTableProps) {
  const [companiesWithDetails, setCompaniesWithDetails] = useState<CompanyWithDetails[]>(
    companies.map(c => ({ ...c }))
  );

  // Update when companies prop changes
  React.useEffect(() => {
    setCompaniesWithDetails(companies.map(c => ({ ...c })));
  }, [companies]);



  if (loading) {
    return (
      <div className="w-full animate-pulse">
        <div className="h-8 bg-gray-200 rounded mb-4"></div>
        {[...Array(5)].map((_, i) => (
          <div key={i} className="h-16 bg-gray-100 rounded mb-2"></div>
        ))}
      </div>
    );
  }

  if (companies.length === 0) {
    return (
      <div className="text-center py-12 text-gray-500">
        <div className="text-6xl mb-4">🏢</div>
        <h3 className="text-lg font-medium mb-2">No companies found</h3>
        <p>Enter a YC batch URL above to get started</p>
      </div>
    );
  }

  return (
    <div className="w-full">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-2xl font-bold text-gray-900">
          YC Companies ({companies.length})
        </h2>
        <button
          onClick={() => {
            const csvContent = generateCSV(companiesWithDetails);
            downloadCSV(csvContent, 'yc-companies.csv');
          }}
          className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
        >
          Export CSV
        </button>
      </div>
      
      <div className="overflow-x-auto bg-white rounded-lg shadow border border-gray-200">
        <table className="min-w-full divide-y divide-gray-200">
                      <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Company
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Description
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Founders
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Batch/Cohort
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Details
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Links
                </th>
              </tr>
            </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {companiesWithDetails.map((company, index) => (
              <tr key={index} className="hover:bg-gray-50 transition-colors">
                <td className="px-6 py-4 whitespace-nowrap">
                  <div className="flex items-center">
                    {company.logo && (
                      <img
                        className="h-10 w-10 rounded-full mr-3 object-cover bg-gray-100"
                        src={company.logo}
                        alt={`${company.name} logo`}
                        onError={(e) => {
                          const target = e.target as HTMLImageElement;
                          target.style.display = 'none';
                        }}
                      />
                    )}
                    <div>
                      <div className="text-sm font-medium text-gray-900">
                        {company.name}
                      </div>
                    </div>
                  </div>
                </td>
                <td className="px-6 py-4">
                  <div className="text-sm text-gray-900 max-w-xs">
                    {company.description || 'No description available'}
                  </div>
                </td>
                <td className="px-6 py-4">
                  <div className="text-sm text-gray-900">
                    {company.detailedFounders && company.detailedFounders.length > 0 ? (
                      <div className="space-y-2">
                        {company.detailedFounders.map((founder, founderIndex) => (
                          <div key={founderIndex} className="border-l-2 border-blue-200 pl-2">
                            <div className="font-medium">{founder.name}</div>
                            {founder.title && (
                              <div className="text-xs text-gray-500">{founder.title}</div>
                            )}
                            {founder.email && (
                              <div className="text-xs text-blue-600">
                                <a href={`mailto:${founder.email}`}>{founder.email}</a>
                              </div>
                            )}
                            <div className="flex space-x-2 text-xs">
                              {founder.linkedinUrl && (
                                <a 
                                  href={founder.linkedinUrl} 
                                  target="_blank" 
                                  rel="noopener noreferrer"
                                  className="text-blue-600 hover:underline"
                                >
                                  LinkedIn
                                </a>
                              )}
                              {founder.twitterUrl && (
                                <a 
                                  href={founder.twitterUrl} 
                                  target="_blank" 
                                  rel="noopener noreferrer"
                                  className="text-black hover:underline"
                                >
                                  𝕏
                                </a>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : company.founders.length > 0 ? (
                      <div className="space-y-1">
                        {company.founders.map((founder, founderIndex) => (
                          <div key={founderIndex}>{founder}</div>
                        ))}
                      </div>
                    ) : (
                      <span className="text-gray-400 text-xs">No founder information available</span>
                    )}
                  </div>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <div className="flex items-center space-x-2">
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                      company.accelerator === 'a16z' ? 'bg-purple-100 text-purple-800' : 'bg-blue-100 text-blue-800'
                    }`}>
                      {company.batch || company.cohort || 'Unknown'}
                    </span>
                    {company.accelerator && (
                      <span className="text-xs text-gray-500 uppercase font-mono">
                        {company.accelerator}
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-6 py-4">
                  <div className="text-sm text-gray-900 space-y-1">
                    {company.location && (
                      <div className="flex items-center">
                        <span className="text-xs text-gray-500 mr-1">📍</span>
                        <span className="text-xs">{company.location}</span>
                      </div>
                    )}
                    {company.teamSize && (
                      <div className="flex items-center">
                        <span className="text-xs text-gray-500 mr-1">👥</span>
                        <span className="text-xs">{company.teamSize} employees</span>
                      </div>
                    )}
                    {company.foundedYear && (
                      <div className="flex items-center">
                        <span className="text-xs text-gray-500 mr-1">📅</span>
                        <span className="text-xs">Founded {company.foundedYear}</span>
                      </div>
                    )}
                    {company.industries && company.industries.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {company.industries.slice(0, 3).map((industry, idx) => (
                          <span key={idx} className="inline-block px-2 py-1 text-xs bg-gray-100 text-gray-700 rounded">
                            {industry}
                          </span>
                        ))}
                        {company.industries.length > 3 && (
                          <span className="text-xs text-gray-500">+{company.industries.length - 3} more</span>
                        )}
                      </div>
                    )}
                  </div>
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm">
                  <div className="flex space-x-2">
                    {company.website && (
                      <a
                        href={company.website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-600 hover:text-blue-900 transition-colors"
                        title="Company Website"
                      >
                        🌐
                      </a>
                    )}
                    {company.linkedinUrl && (
                      <a
                        href={company.linkedinUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-600 hover:text-blue-900 transition-colors"
                        title="LinkedIn"
                      >
                        💼
                      </a>
                    )}
                    <a
                      href={`https://www.ycombinator.com/companies/${company.name.toLowerCase().replace(/\s+/g, '-')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-orange-600 hover:text-orange-900 transition-colors"
                      title="YC Profile"
                    >
                      🚀
                    </a>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function generateCSV(companies: CompanyWithDetails[]): string {
  const headers = [
    'Company Name', 'Description', 'Batch/Cohort', 'Accelerator', 'Website', 
    'Location', 'Team Size', 'Founded Year', 'Industry',
    'Founder Names', 'Founder Emails', 'Founder LinkedIns', 'Founder Twitter/X'
  ];
  const rows = companies.map(company => {
    const founderNames = company.detailedFounders 
      ? company.detailedFounders.map(f => f.name).join('; ')
      : company.founders.join('; ');
    
    const founderEmails = company.detailedFounders
      ? company.detailedFounders.map(f => f.email).filter(Boolean).join('; ')
      : '';
    
    const founderLinkedIns = company.detailedFounders
      ? company.detailedFounders.map(f => f.linkedinUrl).filter(Boolean).join('; ')
      : '';

    const founderTwitters = company.detailedFounders
      ? company.detailedFounders.map(f => f.twitterUrl).filter(Boolean).join('; ')
      : '';

    return [
      company.name,
      company.description?.replace(/"/g, '""') || '',
      company.batch || company.cohort || '',
      company.accelerator || '',
      company.website || '',
      company.location || '',
      company.teamSize?.toString() || '',
      company.foundedYear?.toString() || '',
      company.industry || '',
      founderNames,
      founderEmails,
      founderLinkedIns,
      founderTwitters
    ];
  });

  const csvContent = [
    headers.join(','),
    ...rows.map(row => row.map(cell => `"${cell}"`).join(','))
  ].join('\n');

  return csvContent;
}

function downloadCSV(content: string, filename: string) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
