import pandas as pd
import os
import json
import asyncio
from tqdm.asyncio import tqdm_asyncio
from concurrent.futures import ThreadPoolExecutor
from google import genai
from google.genai.types import GenerateContentConfig, Tool, GoogleSearch

# --- CONFIGURATION ---
GEMINI_MODEL = "gemini-2.5-flash"
BQ_LOCATION_DEFAULT = "us-central1"

# The specific v1beta model endpoint you found
GEMINI_API_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent"
INPUT_CSV_FILE = 'companies.csv'
OUTPUT_CSV_FILE = 'companies_analyzed_gemini_2.0.csv'
CONCURRENT_REQUESTS = 50  # Process 10 companies simultaneously
MAX_COMPANIES = 3065  # Process first 1000 companies
# Save incrementally to avoid losing work on interruption
BATCH_SIZE = 500  # Smaller batches process faster and save more frequently
# --------------------

# Client will be created in main() after reading env/project
client = None

def get_analysis_prompt(company_name, description, website):
    """Creates the prompt for the LLM; Google Search grounding provides live context automatically."""
    return f"""
    You are an expert venture capital analyst. Your task is to analyze a company using live web results via Google Search grounding.
    Your output MUST be a single, valid JSON object and nothing else. Do not wrap it in markdown backticks or any other text.

    Company Information:
    - Name: "{company_name}"
    - Description: "{description}"
    - Website: "{website}"

    Instructions:
    Using grounded web results, perform these tasks quickly and concisely:
    1. Competitor Identification: List up to 5 direct competitors (focus on most relevant).
    2. Blue Ocean vs. Red Ocean Analysis: Classify as "Blue" (new/uncontested) or "Red" (existing/crowded).
    3. Reasoning: Provide a brief 1 sentence explanation for the classification.

    JSON Output:
    {{
      "competitors": ["Competitor A", "Competitor B", "Alternative C"],
      "ocean_strategy": "Red",
      "reasoning": "This is classified as Red Ocean because ..."
    }}
    """

async def analyze_company_async(client: genai.Client, company_name, description, website):
    """Async wrapper for Vertex AI Gemini call."""
    loop = asyncio.get_event_loop()
    with ThreadPoolExecutor() as executor:
        return await loop.run_in_executor(executor, analyze_company_sync, client, company_name, description, website)

def analyze_company_sync(client: genai.Client, company_name, description, website):
    """Calls Vertex AI Gemini with Google Search Retrieval and returns parsed JSON."""
    try:
        prompt = get_analysis_prompt(company_name, description, website)
        response = client.models.generate_content(
            model=GEMINI_MODEL,
            contents=prompt,
            config=GenerateContentConfig(
                tools=[
                    Tool(google_search=GoogleSearch())
                ]
            ),
        )
        text = getattr(response, "text", None) or ""
        
        # Optional: uncomment for debugging
        # print(f"DEBUG - Raw response for {company_name}: '{text[:200]}...'")
        
        if not text.strip():
            return {"error": "Empty response from model"}
        
        # Try to extract JSON if it's wrapped in markdown or other text
        if "```json" in text:
            start = text.find("```json") + 7
            end = text.find("```", start)
            if end != -1:
                text = text[start:end].strip()
        elif "{" in text and "}" in text:
            # Find first { and last }
            start = text.find("{")
            end = text.rfind("}") + 1
            text = text[start:end]
        
        return json.loads(text)
    except Exception as e:
        return {"error": f"An exception occurred: {str(e)}"}

async def main():
    """Main function to read CSV, run analysis, and save results."""
    # Vertex AI requires Google Cloud credentials and project to be configured
    project = os.getenv("GOOGLE_CLOUD_PROJECT") or os.getenv("GCLOUD_PROJECT")
    if not project:
        print("⚠️ GOOGLE_CLOUD_PROJECT is not set. Ensure gcloud auth and project are configured.")

    location = os.getenv("GOOGLE_CLOUD_LOCATION", BQ_LOCATION_DEFAULT)

    global client
    try:
        client = genai.Client(vertexai=True, project=project, location=location)
    except Exception as e:
        print(f"🔴 Failed to initialize Vertex AI client (project={project}, location={location}): {e}")
        return

    print(f"🔄 Reading data from {INPUT_CSV_FILE}...")
    try:
        df = pd.read_csv(INPUT_CSV_FILE)
    except FileNotFoundError:
        print(f"🔴 ERROR: The file '{INPUT_CSV_FILE}' was not found. Make sure it's in the same folder as the script.")
        return
    
    # Limit to first MAX_COMPANIES to stay within API limits
    original_count = len(df)
    df = df.head(MAX_COMPANIES)
    print(f"📋 Processing first {len(df)} companies out of {original_count} total (limited by API quota)")
        
    df['Blue Ocean Red Ocean'] = ''
    df['Competitors'] = ''
    df['Reasoning'] = ''
    
    # Resume support: skip rows already present in existing output
    processed_count = 0
    processed_keys = set()
    header_exists = os.path.exists(OUTPUT_CSV_FILE)
    if header_exists:
        try:
            existing = pd.read_csv(OUTPUT_CSV_FILE)
            # Build a unique key using Company + Website if available, else Company only
            if 'Company' in existing.columns and 'Website' in existing.columns:
                processed_keys = set((existing['Company'].astype(str) + '|' + existing['Website'].astype(str)).tolist())
            elif 'Company' in existing.columns:
                processed_keys = set(existing['Company'].astype(str).tolist())
            processed_count = len(processed_keys)
        except Exception:
            processed_keys = set()
            processed_count = 0

    def make_key(row):
        company_val = str(row.get('Company', ''))
        website_val = str(row.get('Website', ''))
        return f"{company_val}|{website_val}" if website_val else company_val

    if processed_keys:
        mask = ~df.apply(lambda r: make_key(r) in processed_keys, axis=1)
        skipped = (~mask).sum()
        df = df[mask]
        if skipped:
            print(f"↩️ Resuming: skipping {skipped} already-processed rows found in '{OUTPUT_CSV_FILE}'")

    if df.empty:
        print("✅ Nothing to do. All selected rows already processed.")
        return

    total = len(df)
    print(f"🚀 Analyzing {total} companies with Vertex AI Gemini (Google Search Retrieval) (batch size {BATCH_SIZE})...")

    wrote_header = header_exists  # write header only if file doesn't already exist

    try:
        for start_index in range(0, total, BATCH_SIZE):
                end_index = min(start_index + BATCH_SIZE, total)
                batch_df = df.iloc[start_index:end_index].copy()

                # Create async tasks for batch processing
                tasks = []
                for _, row in batch_df.iterrows():
                    company = row.get('Company')
                    description = row.get('Description')
                    website = row.get('Website')
                    if pd.notna(company) and pd.notna(description) and str(description).strip() != '':
                        tasks.append(analyze_company_async(client, company, description, website))
                    else:
                        tasks.append(asyncio.create_task(asyncio.sleep(0, result={"competitors": [], "ocean_strategy": "N/A - Missing Data", "reasoning": "Missing description"})))
                
                # Process batch concurrently with rate limiting
                semaphore = asyncio.Semaphore(CONCURRENT_REQUESTS)
                async def rate_limited_task(task):
                    async with semaphore:
                        return await task
                
                limited_tasks = [rate_limited_task(task) for task in tasks]
                results = await tqdm_asyncio.gather(*limited_tasks, desc=f"Batch {start_index + 1}-{end_index}")

                # Apply results into the batch dataframe (preserving order)
                for idx_in_batch, result in enumerate(results):
                    if "error" not in result:
                        batch_df.iat[idx_in_batch, batch_df.columns.get_loc('Blue Ocean Red Ocean')] = result.get('ocean_strategy', 'Error')
                        batch_df.iat[idx_in_batch, batch_df.columns.get_loc('Competitors')] = ', '.join(result.get('competitors', []))
                        batch_df.iat[idx_in_batch, batch_df.columns.get_loc('Reasoning')] = result.get('reasoning', 'No reasoning provided')
                    else:
                        company_name = batch_df.iloc[idx_in_batch].get('Company')
                        print(f"\n⚠️ Error processing '{company_name}': {result['error']}")
                        batch_df.iat[idx_in_batch, batch_df.columns.get_loc('Blue Ocean Red Ocean')] = 'Error'
                        batch_df.iat[idx_in_batch, batch_df.columns.get_loc('Competitors')] = result['error']
                        batch_df.iat[idx_in_batch, batch_df.columns.get_loc('Reasoning')] = 'Error occurred during analysis'

                # Append batch to CSV
                batch_df.to_csv(
                    OUTPUT_CSV_FILE,
                    mode='a',
                    header=not wrote_header,
                    index=False
                )
                wrote_header = True
                print(f"💾 Saved batch {start_index + 1}-{end_index} to '{OUTPUT_CSV_FILE}'")

    except KeyboardInterrupt:
        print("\n🛑 Interrupted by user. Completed batches are saved. You can re-run to resume.")
        return

    print(f"\n✅ Analysis complete! Results saved to '{OUTPUT_CSV_FILE}'")

if __name__ == "__main__":
    asyncio.run(main())