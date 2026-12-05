// The chat's streaming call. /api/chat answers with a stream of JSON lines.
import { ApiError, signedInDoctorId } from './api.js';

const UNREACHABLE = 'Cannot reach the server. Is it running (npm start in the project folder)?';

export async function streamChat({ conversationId, message, signal, onEvent }) {
  let response;
  try {
    response = await fetch('/api/chat', {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json', 'X-Doctor-Id': signedInDoctorId() ?? '' },
      body: JSON.stringify({ conversationId, message }),
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError(UNREACHABLE, 0);
  }
  if (!response.ok || !response.body) {
    const data = await response.json().catch(() => null);
    throw new ApiError(data?.error || UNREACHABLE, response.status);
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffered = '';
  let finished = false;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffered += value;
    const lines = buffered.split('\n');
    buffered = lines.pop();
    for (const line of lines.filter(Boolean)) {
      const event = JSON.parse(line);
      if (event.type === 'error') throw new ApiError(event.error, 500);
      if (event.type === 'done') finished = true;
      else onEvent(event);
    }
  }
  if (!finished) throw new ApiError('The reply was interrupted. Please try again.', 0);
}
