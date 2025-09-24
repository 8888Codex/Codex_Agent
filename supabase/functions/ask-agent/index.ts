import { serve } from "https://deno.land/std@0.224.0/http/server.ts"
import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { OpenAI } from "https://esm.sh/openai@4.52.7"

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
    // Criar um cliente Supabase para autenticar o usuário a partir do token JWT
    const supabaseClient: SupabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: req.headers.get('Authorization')! } } }
    )
    const { data: { user }, error: userError } = await supabaseClient.auth.getUser();
    if (userError || !user) throw new Error("Falha na autenticação: " + userError?.message);

    // Usar um cliente com a service role key para operações de admin (bypassar RLS quando necessário)
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const { query, conversationHistory } = await req.json();
    if (!query) {
      throw new Error("A consulta é obrigatória");
    }

    const embeddingResponse = await openai.embeddings.create({
      model: "text-embedding-3-small",
      input: query,
    });
    const queryEmbedding = embeddingResponse.data[0].embedding;

    // Chamar a RPC com o ID do usuário autenticado para garantir a segurança
    const { data: sections, error: matchError } = await supabaseAdmin.rpc('match_document_sections', {
      query_embedding: queryEmbedding,
      match_threshold: 0.78,
      match_count: 5,
      p_user_id: user.id
    });

    if (matchError) throw matchError;

    const contextText = sections.map((s: any) => s.content).join("\n\n---\n\n");

    // Processar as fontes para criar uma lista única para exibição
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
      Você é um assistente de IA prestativo para uma empresa. Sua tarefa é responder às perguntas do usuário com base estritamente no contexto fornecido e no histórico da conversa.
      Se a resposta não estiver no contexto, diga "Desculpe, não encontrei informações sobre isso na minha base de conhecimento." e não adicione mais nada.
      Não invente respostas.
      **Use formatação Markdown (como listas, negrito, itálico, etc.) para tornar suas respostas mais claras e legíveis sempre que apropriado.**

      Contexto dos Documentos:
      ${contextText}
    `;

    const completionResponse = await openai.chat.completions.create({
      model: "gpt-4",
      messages: [
        { role: "system", content: prompt },
        ...historyMessages,
        { role: "user", content: query },
      ],
      temperature: 0.2,
      max_tokens: 1024,
    });

    const answer = completionResponse.choices[0].message.content;

    return new Response(JSON.stringify({ answer, sources: uniqueSources }), {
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