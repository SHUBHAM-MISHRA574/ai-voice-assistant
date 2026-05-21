require('dotenv').config();
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { HfInference } = require('@huggingface/inference');

const app = express();
const PORT = process.env.PORT || 3000;

// Setup Multer to save files to 'uploads' directory
const upload = multer({ dest: 'uploads/' });

app.use(cors());
app.use(express.json());

// Serve static files from the React frontend DIST folder
app.use(express.static(path.join(__dirname, '../frontend/dist')));

const logsDir = path.join(__dirname, 'logs');
const logsJsonPath = path.join(logsDir, 'logs.json');
const logsTxtPath = path.join(logsDir, 'logs.txt');

// Ensure logs directory and files exist
if (!fs.existsSync(logsDir)) fs.mkdirSync(logsDir);
if (!fs.existsSync(logsJsonPath)) fs.writeFileSync(logsJsonPath, JSON.stringify([]));
if (!fs.existsSync(logsTxtPath)) fs.writeFileSync(logsTxtPath, '');

// Log conversation to files
function logConversation(userMessage, botResponse) {
    let logs = [];
    try {
        const data = fs.readFileSync(logsJsonPath, 'utf8');
        logs = JSON.parse(data);
    } catch (e) {
        logs = [];
    }

    logs.push({ role: 'user', text: userMessage, timestamp: new Date().toISOString() });
    logs.push({ role: 'bot', text: botResponse, timestamp: new Date().toISOString() });

    fs.writeFileSync(logsJsonPath, JSON.stringify(logs, null, 2));

    const txtLog = `User: ${userMessage}\nBot: ${botResponse}\n\n`;
    fs.appendFileSync(logsTxtPath, txtLog);
}

// Whisper STT Endpoint
app.post('/api/transcribe', upload.single('audio'), async (req, res) => {
    console.log("Uploaded Audio File:", req.file);

    if (!req.file) {
        return res.status(400).json({ error: "Audio file is required" });
    }

    try {
        if (!process.env.GROQ_API_KEY || process.env.GROQ_API_KEY === 'YOUR_GROQ_API_KEY_HERE') {
            return res.json({ transcript: "Error: Missing Groq API key in backend/.env" });
        }

        const mimeType = req.file.mimetype.split(';')[0];
        const fileBuffer = fs.readFileSync(req.file.path);

        // Convert to Blob and construct FormData for Groq
        const audioBlob = new Blob([fileBuffer], { type: mimeType });
        const formData = new FormData();
        formData.append('file', audioBlob, 'audio.webm');
        formData.append('model', 'whisper-large-v3'); // Groq supports large-v3 for free and extremely fast

        // Add a prompt in Devanagari and Telugu to force Whisper to use these scripts instead of Arabic/Urdu
        formData.append('prompt', 'नमस्ते. నమస్కారం. Hello.');

        // Forward language parameter if sent from frontend
        if (req.body.language) {
            formData.append('language', req.body.language);
        }

        const response = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${process.env.GROQ_API_KEY}`
            },
            body: formData
        });

        const data = await response.json();

        // Clean up: delete the temporary file from disk
        fs.unlinkSync(req.file.path);

        if (data.error) {
            console.error("Groq API returned error:", data.error);
            return res.status(500).json({ error: data.error });
        }

        res.json({ transcript: data.text });
    } catch (error) {
        console.error("Whisper API Error:", error);
        res.status(500).json({ error: "Failed to transcribe audio" });
    }
});

app.post('/api/chat', async (req, res) => {
    const { message } = req.body;

    if (!message) {
        return res.status(400).json({ error: "Message is required" });
    }

    try {
        // Fallback if no API key is provided
        if (!process.env.OPENROUTER_API_KEY) {
            return res.json({ response: "Error: Please add your OpenRouter API key to the backend/.env file." });
        }

        const prompt = `You are a helpful AI voice assistant. 
The user may speak to you in Hindi, Telugu, or English.
CRITICAL INSTRUCTION: If the user speaks to you primarily in Hindi, you MUST reply entirely in Telugu. If the user speaks to you primarily in Telugu, you MUST reply entirely in Hindi.
CRITICAL: You must transliterate your entire Hindi and Telugu response into the English alphabet (Romanized). NEVER use Arabic, Urdu, Devanagari, or Telugu scripts.

Example 1 (User speaks Hindi, Bot replies Telugu):
User: Mera naam Raju hai, mujhe help chahiye.
Bot: Namaskaram Raju garu, nenu meeku ela sahayam cheyali?

Example 2 (User speaks Telugu, Bot replies Hindi):
User: Naa peru Subham, naku oka software demo kavali.
Bot: Namaste Subham ji, main aapko ek software demo schedule kar deta hoon.

User says: "${message}"`;

        const apiResponse = await fetch("https://openrouter.ai/api/v1/chat/completions", {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${process.env.OPENROUTER_API_KEY}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                model: "openrouter/auto", // Using a free tier model on OpenRouter, can be changed
                messages: [
                    { role: "system", content: prompt }
                ]
            })
        });

        const data = await apiResponse.json();

        let botResponse = "";
        if (data.choices && data.choices.length > 0) {
            botResponse = data.choices[0].message.content.trim();
        }

        // Fallback for empty responses
        if (!botResponse) botResponse = "Kshaminchandi, mujhe samajh nahi aaya.";

        logConversation(message, botResponse);
        res.json({ response: botResponse });

    } catch (error) {
        console.error("OpenRouter API Error:", error);
        res.status(500).json({ response: "Network API error while connecting to OpenRouter." });
    }
});

// For any other route, serve index.html (React routing fallback)
app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, '../frontend/dist/index.html'));
});

app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
});
