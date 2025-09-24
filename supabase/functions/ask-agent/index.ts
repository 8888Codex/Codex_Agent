import { serve } from "https://deno.land/std@0.224.0/http/server.ts"
import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { OpenAI } from "https://esm.sh/openai@4.52.7"
import { OpenAIStream, StreamingTextResponse } from 'https://esm.sh/ai'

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

  try {
    const supabaseClient: SupabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: req.headers.get('Authorization')! } } }
    )
    const { data: { user }, error: userError } = await supabaseClient.auth.getUser();
    if (userError || !user) throw new Error("Falha na autenticação: " + userError?.message);

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const { query, conversationHistory } = await req.json();
    if (!query) throw new Error("A consulta é obrigatória");

    const embeddingResponse = await openai.embeddings.create({
      model: "text-embedding-3-small",
      input: query,
    });
    const queryEmbedding = embeddingResponse.data[0].embedding;

    const { data: sections, error: matchError } = await supabaseAdmin.rpc('match_document_sections', {
      query_embedding: queryEmbedding,
      match_threshold: 0.78,
      match_count: 5,
      p_user_id: user.id
    });

    if (matchError) throw matchError;

    const contextText = sections.map((s: any) => s.content).join("\n\n---\n\n");
    const sources = sections.map((s: any) => ({
        name: s.source_name,
        type: s.source_type,
        url: s.source_url
    }));
    const uniqueSources = Array.from(new Map(sources.map(s => [s.name, s])).values());

    const historyMessages = (conversationHistory || []).map((msg: { sender: string; content: string; }) => ({
      role: msg.sender === 'user' ? 'user' : 'assistant',
      content: msg.content
    }));

    const prompt = `
      Você é um assistente de IA prestativo. Sua tarefa é responder às perguntas do usuário com base estritamente no contexto fornecido e no histórico da conversa.
      Se a resposta não estiver no contexto, diga "Desculpe, não encontrei informações sobre isso na minha base de conhecimento."
      Use formatação Markdown (listas, negrito, etc.) para tornar suas respostas mais claras.

      Contexto:
      ${contextText}
    `;

    const response = await openai.chat.completions.create({
      model: "gpt-4",
      messages: [
        { role: "system", content: prompt },
        ...historyMessages,
        { role: "user", content: query },
      ],
      stream: true,
    });

    const stream = OpenAIStream(response);
    
    const customHeaders = {
        ...corsHeaders,
        'x-sources': encodeURIComponent(JSON.stringify(uniqueSources))
    };

    return new StreamingTextResponse(stream, { headers: customHeaders });

  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 500,
    });
  }
});