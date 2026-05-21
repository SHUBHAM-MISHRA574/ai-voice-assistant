import { useState, useEffect, useRef } from 'react';
import { Mic, MicOff, Bot } from 'lucide-react';
import gsap from 'gsap';

function App() {
  const [messages, setMessages] = useState([
    { role: 'bot', text: 'Namaste! Nenu meeku ela sahayam cheyali? (How can I help you?)' }
  ]);
  const [isRecording, setIsRecording] = useState(false);
  const [transcript, setTranscript] = useState('Click Mic to Speak');
  const [inputText, setInputText] = useState('');

  const micBtnRef = useRef(null);
  const chatContainerRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const synthRef = useRef(window.speechSynthesis);

  // Auto-scroll to bottom of chat
  useEffect(() => {
    if (chatContainerRef.current) {
      chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
    }
  }, [messages]);

  useEffect(() => {
    // Ensure voices are loaded
    synthRef.current.onvoiceschanged = () => synthRef.current.getVoices();
  }, []);

  const handleUserMessage = async (msg) => {
    setMessages(prev => [...prev, { role: 'user', text: msg }]);
    setTranscript("Thinking...");

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: msg })
      });
      const data = await response.json();

      setMessages(prev => [...prev, { role: 'bot', text: data.response }]);
      setTranscript("Waiting for input...");
      speak(data.response);
    } catch (err) {
      console.error(err);
      setTranscript("Network Error.");
    }
  };

  const speak = (text) => {
    const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(text)}&tl=hi&client=tw-ob`;
    const audio = new Audio(url);
    audio.play().catch(e => {
      console.error("Audio playback failed, falling back to browser TTS", e);
      if (synthRef.current.speaking) synthRef.current.cancel();
      const utterThis = new SpeechSynthesisUtterance(text);
      const voices = synthRef.current.getVoices();
      const indianVoice = voices.find(v => v.name.includes('Google') && v.lang.includes('hi')) || voices.find(v => v.lang === 'hi-IN' || v.lang === 'en-IN');
      if (indianVoice) utterThis.voice = indianVoice;
      synthRef.current.speak(utterThis);
    });
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      let audioChunks = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunks.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });

        console.log("Audio Blob:", audioBlob);
        console.log("Blob size:", audioBlob.size);
        console.log("Blob type:", audioBlob.type);

        if (audioBlob.size === 0) {
          console.error("Recording failed: audio blob size is 0");
          setTranscript("Recording failed (No audio captured)");
          // Stop all tracks to release mic
          stream.getTracks().forEach(track => track.stop());
          return;
        }

        await sendAudioToWhisper(audioBlob);

        // Stop all tracks to release mic
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorder.start();
      setIsRecording(true);
      setTranscript("Listening (Whisper ASR)...");

      // GSAP Pulse Animation
      gsap.to(micBtnRef.current, {
        scale: 1.1,
        boxShadow: "0 0 0 15px rgba(239, 68, 68, 0)",
        repeat: -1,
        duration: 1.5,
        ease: "power1.inOut"
      });
    } catch (err) {
      console.error("Mic access denied or error:", err);
      setTranscript("Microphone access denied!");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      setTranscript("Transcribing audio...");
      gsap.killTweensOf(micBtnRef.current);
      gsap.to(micBtnRef.current, { scale: 1, boxShadow: "0 0 0 0 rgba(239, 68, 68, 0)", duration: 0.3 });
    }
  };

  const sendAudioToWhisper = async (audioBlob) => {
    const formData = new FormData();
    formData.append('audio', audioBlob, 'recording.webm');
    formData.append('language', 'hi');  ////////////////////////////////////////////////////

    try {
      const response = await fetch('/api/transcribe', {
        method: 'POST',
        body: formData,
      });
      const data = await response.json();

      if (data.transcript && !data.transcript.includes('Error')) {
        handleUserMessage(data.transcript);
      } else {
        setTranscript(data.transcript || "Failed to transcribe audio.");
      }
    } catch (error) {
      console.error("Upload error:", error);
      setTranscript("Failed to upload audio.");
    }
  };

  const toggleRecording = () => {
    if (isRecording) {
      stopRecording();
    } else {
      startRecording();
    }
  };

  const handleTextSubmit = (e) => {
    e.preventDefault();
    if (!inputText.trim()) return;
    handleUserMessage(inputText.trim());
    setInputText('');
  };

  return (
    <div className="w-full max-w-[420px] h-[90vh] max-h-[800px] bg-glass backdrop-blur-xl border border-glass-border rounded-3xl flex flex-col overflow-hidden shadow-2xl relative">

      {/* Header */}
      <header className="flex items-center p-5 border-b border-glass-border bg-black/20">
        <div className="w-12 h-12 rounded-full bg-glass border border-glass-border flex items-center justify-center mr-4">
          <Bot className="text-blue-400 w-6 h-6" />
        </div>
        <div>
          <h1 className="text-lg font-semibold text-white">AI Voice Assistant</h1>
          <p className="text-sm text-slate-400">Whisper</p>
        </div>
      </header>

      {/* Chat Area */}
      <main ref={chatContainerRef} className="flex-1 p-5 overflow-y-auto flex flex-col gap-4 chat-scroll">
        {messages.map((m, idx) => (
          <div
            key={idx}
            className={`max-w-[80%] p-3 rounded-2xl text-[0.95rem] leading-relaxed ${m.role === 'user'
              ? 'bg-white/10 self-end border border-glass-border rounded-br-sm'
              : 'bg-blue-500/20 self-start border border-blue-500/30 rounded-bl-sm text-blue-50'
              }`}
          >
            {m.text}
          </div>
        ))}
      </main>

      {/* Transcript */}
      <div className="px-5 py-4 bg-black/30 border-t border-glass-border min-h-[60px] flex items-center">
        <p className="text-sm text-slate-400 italic w-full">{transcript}</p>
      </div>

      {/* Text Input Fallback */}
      <form onSubmit={handleTextSubmit} className="px-5 py-3 bg-black/20 border-t border-glass-border flex gap-2">
        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder="Type message if mic fails..."
          className="flex-1 bg-white/5 border border-glass-border rounded-lg px-4 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
        />
        <button type="submit" className="bg-blue-500 hover:bg-blue-600 text-white px-4 py-2 rounded-lg text-sm transition-colors">
          Send
        </button>
      </form>

      {/* Controls */}
      <footer className="p-4 flex flex-col items-center gap-3 bg-black/20 border-t border-glass-border">
        <button
          ref={micBtnRef}
          onClick={toggleRecording}
          className={`w-16 h-16 rounded-full flex items-center justify-center text-white transition-colors duration-300 shadow-lg ${isRecording ? 'bg-red-500 shadow-red-500/40' : 'bg-blue-500 hover:bg-blue-600 shadow-blue-500/40'
            }`}
        >
          {isRecording ? <MicOff className="w-8 h-8" /> : <Mic className="w-8 h-8" />}
        </button>
        <div className="flex items-center gap-2 text-sm text-slate-400">
          <span className={`w-2 h-2 rounded-full ${isRecording ? 'bg-red-500' : 'bg-slate-500'}`}></span>
          {isRecording ? 'Listening...' : 'Click Mic to Speak'}
        </div>
      </footer>

    </div>
  );
}

export default App;
