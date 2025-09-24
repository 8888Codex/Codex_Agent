import { serve } from "https://deno.land/std@0.224.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { OpenAI } from "https://esm.sh/openai@4.52.7"
import { RecursiveCharacterTextSplitter } from "https://esm.sh/langchain/text_splitter"
import { YoutubeTranscript } from 'https://esm.sh/youtube-transcript'
import pdf from 'https://esm.sh/pdf-parse@1.1.1'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const openai = new OpenAI({
  apiKey: Deno.env.get("OPENAI_API_KEY"),
});

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  const supabaseAdmin = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  );

  const { knowledgeBaseId } = await req.json();
  if (!knowledgeBaseId) {
    return new Response(JSON.stringify({ error: "knowledgeBaseId is required" }), { status: 400 });
  }

  try {
    await supabaseAdmin.from('knowledge_bases').update({ status: 'processing', error_message: null }).eq('id', knowledgeBaseId);

    const { data: record, error: fetchError } = await supabaseAdmin
      .from('knowledge_bases')
      .select('*')
      .eq('id', knowledgeBaseId)
      .single();

    if (fetchError) throw fetchError;
    if (!record) throw new Error("Base de conhecimento não encontrada");

    let content = '';

    if (record.source_type === 'file') {
      if (!record.storage_object_path) throw new Error("Caminho do arquivo ausente");
      
      const { data: fileData, error: downloadError } = await supabaseAdmin.storage
        .from('knowledge_files')
        .download(record.storage_object_path);
      
      if (downloadError) throw downloadError;

      const fileName = record.file_name?.toLowerCase() || '';
      
      if (fileName.endsWith('.txt')) {
        content = await fileData.text();
      } else if (fileName.endsWith('.pdf')) {
        const pdfBuffer = await fileData.arrayBuffer();
        const pdfData = await pdf(pdfBuffer);
        content = pdfData.text;
      } else {
        throw new Error(`Tipo de arquivo não suportado: ${record.file_name}`);
      }

    } else if (record.source_type === 'youtube') {
      if (!record.source_metadata?.url) throw new Error("URL do YouTube ausente");
      const transcript = await YoutubeTranscript.fetchTranscript(record.source_metadata.url);
      content = transcript.map(item => item.text).join(' ');
    }

    if (!content) {
      throw new Error("Nenhum conteúdo para processar.");
    }

    const splitter = new RecursiveCharacterTextSplitter({ chunkSize: 1000, chunkOverlap: 200 });
    const chunks = await splitter.splitText(content);

    const embeddingResponse = await openai.embeddings.create({
      model: "text-embedding-3-small",
      input: chunks,
    });

    const sections = chunks.map((chunk, index) => ({
      knowledge_base_id: knowledgeBaseId,
      content: chunk,
      embedding: embeddingResponse.data[index].embedding,
      token_count: Math.ceil(chunk.length / 4)
    }));

    const { error: insertError } = await supabaseAdmin.from('document_sections').insert(sections);
    if (insertError) throw insertError;

    await supabaseAdmin.from('knowledge_bases').update({ status: 'completed' }).eq('id', knowledgeBaseId);

    return new Response(JSON.stringify({ message: "Processado e salvo com sucesso." }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 200,
    });

  } catch (error) {
    await supabaseAdmin.from('knowledge_bases').update({ status: 'failed', error_message: error.message }).eq('id', knowledgeBaseId);
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 500,
    });
  }
});