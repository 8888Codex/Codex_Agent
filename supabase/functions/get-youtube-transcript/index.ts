import { serve } from "https://deno.land/std@0.224.0/http/server.ts"
import { YoutubeTranscript } from 'https://esm.sh/youtube-transcript';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  // Handle CORS preflight request
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { videoUrl } = await req.json()
    if (!videoUrl) {
      throw new Error('videoUrl is required');
    }

    const transcript = await YoutubeTranscript.fetchTranscript(videoUrl);
    
    if (!transcript || transcript.length === 0) {
      return new Response(JSON.stringify({ error: 'No transcript found for this video.' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 404,
      })
    }

    // Combine transcript parts into a single text block
    const fullText = transcript.map(item => item.text).join(' ');

    return new Response(JSON.stringify({ transcript: fullText }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 200,
    })
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 400,
    })
  }
})