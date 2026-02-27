import express from "express";
import dotenv from "dotenv";
import fetch from "node-fetch";
import path from "path";
import { fileURLToPath } from "url";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Needed for ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.post("/api/explain", async (req, res) => {
  const { label, confidence } = req.body;

  const prompt = `
You are a plant science expert helping a 9th grade student.

Plant condition detected: ${label}
Confidence: ${(confidence * 100).toFixed(1)}%

1. Explain in simple terms what is happening.
2. Give 3 easy remedial steps.
3. Suggest a short, safe school experiment.

Keep language simple.
`;

  try {
    const response = await fetch("https://api.mistral.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${process.env.MISTRAL_API_KEY}`
      },
      body: JSON.stringify({
        model: "mistral-large-latest",
        messages: [{ role: "user", content: prompt }],
        temperature: 0.7
      })
    });

    const data = await response.json();
    const explanation = data.choices?.[0]?.message?.content || "No response";

    res.json({ explanation });

  } catch (error) {
    res.status(500).json({ explanation: "Error calling Mistral API" });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});