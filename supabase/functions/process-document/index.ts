import { serve } from "https://deno.land/std@0.224.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { OpenAI } from "https://esm.sh/openai@4.52.7"
import { RecursiveCharacterTextSplitter } from "https://esm.sh/langchain/text_splitter"
import { YoutubeTranscript } from 'https://esm.sh/youtube-transcript'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// Initialize OpenAI client with the API key from Supabase secrets
const openai = new OpenAI({
  apiKey: Deno.env.get("OPENAI_API_KEY"),
});

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { knowledgeBaseId } = await req.json();
    if (!knowledgeBaseId) {
      throw new Error("knowledgeBaseId is required");
    }

    // Create a Supabase client with service role key to bypass RLS
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    // Fetch the knowledge base record
    const { data: record, error: fetchError } = await supabaseAdmin
      .from('knowledge_bases')
      .select('*')
      .eq('id', knowledgeBaseId)
      .single();

    if (fetchError) throw fetchError;
    if (!record) throw new Error("Knowledge base not found");

    let content = '';

    // Get content based on source type
    if (record.source_type === 'file') {
      if (!record.storage_object_path) throw new Error("File path is missing");
      
      const { data: fileData, error: downloadError } = await supabaseAdmin.storage
        .from('knowledge_files')
        .download(record.storage_object_path);
      
      if (downloadError) throw downloadError;

      // For now, only process .txt files
      if (record.file_name && record.file_name.endsWith('.txt')) {
        content = await fileData.text();
      } else {
        console.log(`File type for ${record.file_name} not yet supported.`);
        return new Response(JSON.stringify({ message: "File type not supported yet" }), { status: 200 });
      }
    } else if (record.source_type === 'youtube') {
      if (!record.source_metadata?.url) throw new Error("YouTube URL is missing");
      
      const transcript = await YoutubeTranscript.fetchTranscript(record.source_metadata.url);
      content = transcript.map(item => item.text).join(' ');
    }

    if (!content) {
      throw new Error("No content to process.");
    }

    // Split content into chunks
    const splitter = new RecursiveCharacterTextSplitter({
      chunkSize: 1000,
      chunkOverlap: 200,
    });
    const chunks = await splitter.splitText(content);

    // Generate embeddings for each chunk
    const embeddingResponse = await openai.embeddings.create({
      model: "text-embedding-3-small",
      input: chunks,
    });

    // Prepare data for insertion
    const sections = chunks.map((chunk, index) => ({
      knowledge_base_id: knowledgeBaseId,
      content: chunk,
      embedding: embeddingResponse.data[index].embedding,
    }));

    // Store chunks and embeddings in the database
    const { error: insertError } = await supabaseAdmin
      .from('document_sections')
      .insert(sections);

    if (insertError) throw insertError;

    return new Response(JSON.stringify({ message: "Successfully processed and embedded." }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 200,
    });

  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 500,
    });
  }
});