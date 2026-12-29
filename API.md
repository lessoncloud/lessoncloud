# LessonCloud AI API

| | |
|---|---|
| Address | `https://llm-server.lessoncloud.app` |
| Base URL for OpenAI libraries | `https://llm-server.lessoncloud.app/v1` |
| Key | `Authorization: Bearer lc_...` on every request except `/health` |
| Format | JSON in and out. Speech and job files are returned as the file itself |

Keep the key on your server. Never put it in a web page or a mobile app, where anyone can read it.

## All endpoints

| Method and path | Purpose |
|---|---|
| `GET /health` | Is the service up, and which models are ready. No key needed |
| `GET /v1/models` | All models, with `type` (`text`, `image`, `speech`) and `ready` |
| `POST /v1/chat/completions` | Text, OpenAI chat format. **Use this one by default** |
| `POST /v1/responses` | Text, OpenAI Responses format |
| `POST /v1/messages` | Text, Anthropic format |
| `POST /v1/images/generations` | Make images |
| `POST /v1/audio/speech` | Text to speech |
| `POST /v1/jobs` | Start one or more steps in the background |
| `GET /v1/jobs?limit=20` | Your latest jobs, up to 100 |
| `GET /v1/jobs/{id}` | Status, progress and results of a job |
| `POST /v1/jobs/{id}/cancel` | Cancel a job |
| `GET /v1/jobs/{id}/files/{name}` | Download an image or WAV that a job made |

Leave `model` out and the gateway chooses the best one. To choose yourself, send an `id` from `/v1/models`.

## Text

```bash
curl https://llm-server.lessoncloud.app/v1/chat/completions \
  -H "Authorization: Bearer $LESSONCLOUD_KEY" -H "Content-Type: application/json" \
  -d '{"messages": [{"role": "system", "content": "You are a teacher."}, {"role": "user", "content": "Explain rain to a child."}]}'
```

The answer is in `choices[0].message.content`.

| Field | Meaning |
|---|---|
| `messages` | Required. `role` is `system`, `user` or `assistant` |
| `stream` | `true` sends the answer piece by piece as server-sent events, ending with `data: [DONE]` |
| `max_tokens` | Longest answer |
| `temperature` | Lower is more predictable, higher is more varied |
| `reasoning_effort` | `none` answers at once. `low`, `medium` or `high` thinks first, which is slower |
| `response_format` | `{"type": "json_object"}` for JSON |
| `tools` | Functions the model may ask you to call |
| `library` | Bases the answer on textbooks. See the next section |

To ask about a picture, send `content` as a list:

```json
{"messages": [{"role": "user", "content": [
  {"type": "text", "text": "What is in this picture?"},
  {"type": "image_url", "image_url": {"url": "data:image/png;base64,iVBORw0..."}}
]}]}
```

## Textbooks

Add `library` to a text request. The service finds passages in the books of that board and class and gives them to the model:

```json
{"messages": [...], "library": {"board": "CBSE", "class": 10, "subject": "Agriculture", "query": "irrigation methods", "limit": 5}}
```

- `board` uses only that board's books; a board without books gives no passages. Without it, send `country`.
- The header `X-LessonCloud-Sources` lists the books and pages used, such as `[{"title":"Agriculture","pages":[41,42]}]`. It is `[]` when nothing fits, and the model then uses its own knowledge.
- The key needs the permission **Embeddings**; without it the answer is 403.
- `GET /v1/library` lists the boards, classes and subjects that have books.

LessonCloud only retrieves. The books are prepared on the AI computer beforehand, and the platform saves nothing in the library. At search time only the search words are turned into a vector.

## Images

```json
POST /v1/images/generations
{"prompt": "Labelled diagram of a leaf, flat vector, white background", "size": "1024x1024", "n": 1}
```

The answer is `{"data": [{"b64_json": "<PNG in base64>"}]}`. `size` can be 256 to 2048 on each side, and `n` 1 to 4. One 1024x1024 image takes about 20 seconds. For several or larger images, use a job.

## Speech

```json
POST /v1/audio/speech
{"input": "नमस्ते बच्चों", "voice": "Divya"}
```

The answer is a WAV file. `input` can be up to 20,000 characters. For long text, use a job. Without `voice`, the server chooses one for the language of the text.

| Language | Voices |
|---|---|
| Assamese | Amit, Sita, Poonam, Rakesh |
| Bengali | Aditi, Arjun, Tapan, Rashmi, Arnav, Riya |
| Bodo | Bikram, Maya, Kalpana |
| Chhattisgarhi | Bhanu, Champa |
| Dogri | Karan |
| English | Mary, Thoma, Swapna, Dinesh, Meera, Jatin, Aakash, Sneha, Kabir, Tisha, Chingkhei, Thoiba, Priya, Tarun, Gauri, Nisha, Raghav, Kavya, Ravi, Vikas, Riya |
| Gujarati | Neha, Yash |
| Hindi | Divya, Rohit, Aman, Rani |
| Kannada | Anu, Suresh, Chetan, Vidya |
| Malayalam | Anjali, Harish, Anju |
| Manipuri | Laishram, Ranjit |
| Marathi | Sunita, Sanjay, Nikhil, Radha, Varun, Isha |
| Nepali | Amrita |
| Odia | Debjani, Manas |
| Punjabi | Gurpreet, Divjot |
| Sanskrit | Aryan |
| Tamil | Jaya, Kavitha |
| Telugu | Lalitha, Prakash, Kiran |

## Jobs

Use a job for anything that may take more than a minute, or for several steps. It answers at once with an `id`, and you ask for the result every few seconds.

```json
POST /v1/jobs
Idempotency-Key: lesson-42

{"metadata": {"lesson": 42}, "steps": [
  {"id": "outline", "type": "text",   "input": {"prompt": "Outline a short lesson on rain.", "system": "You are a teacher."}},
  {"id": "picture", "type": "image",  "input": {"prompt": "Flat vector rain cloud", "size": "1024x1024"}},
  {"id": "audio",   "type": "speech", "input": {"text": "{{steps.outline}}", "voice": "Mary"}}
]}
```

- `{{steps.outline}}` inserts the text of an earlier step. Steps that do not depend on each other run at the same time.
- `Idempotency-Key` is optional. If you send the same request twice with the same key, only one job is made.
- One job can have up to 50 steps. For a single step you can send just `{"type": "text", "input": {"prompt": "..."}}`.

`GET /v1/jobs/{id}` returns:

```json
{"id": "job_...", "status": "succeeded", "progress": {"completed": 3, "total": 3}, "metadata": {"lesson": 42}, "steps": [
  {"id": "outline", "type": "text",  "status": "succeeded", "output": {"text": "..."}, "error": null},
  {"id": "picture", "type": "image", "status": "succeeded", "output": {"files": [{"name": "picture-0.png", "url": "/v1/jobs/job_.../files/picture-0.png"}]}, "error": null}
]}
```

`status` is `queued`, `running`, `succeeded`, `failed` or `cancelled`. Download files with the same key, and save them: jobs and files are deleted after 7 days.

## Code

Python, with `pip install openai`:

```python
import os
from openai import OpenAI

ai = OpenAI(base_url="https://llm-server.lessoncloud.app/v1", api_key=os.environ["LESSONCLOUD_KEY"])
answer = ai.chat.completions.create(model="auto", messages=[{"role": "user", "content": "Explain rain to a child."}])
print(answer.choices[0].message.content)
```

JavaScript on a server:

```js
const reply = await fetch('https://llm-server.lessoncloud.app/v1/chat/completions', {
  method: 'POST',
  headers: {Authorization: `Bearer ${process.env.LESSONCLOUD_KEY}`, 'Content-Type': 'application/json'},
  body: JSON.stringify({messages: [{role: 'user', content: 'Explain rain to a child.'}]}),
});
const data = await reply.json();
if (!reply.ok) throw new Error(data.error.message);
console.log(data.choices[0].message.content);
```

PHP:

```php
$ch = curl_init('https://llm-server.lessoncloud.app/v1/chat/completions');
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_TIMEOUT => 100,
    CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . getenv('LESSONCLOUD_KEY'), 'Content-Type: application/json'],
    CURLOPT_POSTFIELDS => json_encode(['messages' => [['role' => 'user', 'content' => 'Explain rain to a child.']]]),
]);
$data = json_decode(curl_exec($ch), true);
echo $data['choices'][0]['message']['content'] ?? $data['error']['message'];
```

## Errors and limits

Errors look like `{"error": {"message": "...", "type": "..."}}`.

| Code | Meaning | What to do |
|---|---|---|
| 400 | Something in the request is wrong | Read the message and correct it |
| 401 | The key is missing or wrong | Check the `Authorization` header |
| 403 | This key may not use that type of model | Change the key's permissions in the control panel |
| 404 | No such address, job or file | Check the address |
| 429 | Too many requests | Wait a few seconds and try again |
| 502, 503 | The model failed, is busy or is offline | Wait 5 seconds and try again |
| 524, 530 | Cloudflare: over 100 seconds, or the tunnel is down | Use a job or `stream`. For 530, restart the tunnel |

A key allows 60 requests a minute and 20 unfinished jobs unless you change it in the control panel.

Useful headers in the answer: `X-LessonCloud-Model` (who answered), `X-LessonCloud-Reason` (why it was chosen) and `X-Request-Id` (find the request in the panel's Traffic page).
