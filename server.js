require('dotenv').config();
const express = require('express');
const { OpenAI } = require('openai');
const cors = require('cors');
const multer = require('multer');
const mammoth = require('mammoth');
const pdf = require('pdf-parse');

const app = express();
const PORT = process.env.PORT || 3000;

// Vérifier la clé API
if (!process.env.OPENAI_API_KEY) {
  console.error('❌ ERREUR: OPENAI_API_KEY non définie !');
  console.log('\n🔑 1. Obtenez une clé sur: https://platform.openai.com/api-keys');
  console.log('  2. Créez un fichier .env avec: OPENAI_API_KEY=sk-...');
  console.log('  3. Redémarrez le serveur\n');
  process.exit(1);
}

// Configurer OpenAI
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY
});

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static('.'));

// Config upload mémoire (pas de stockage disque)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: (req, file, cb) => {
    const allowedTypes = [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/msword',
      'text/plain'
    ];
    
    const allowedExtensions = ['.pdf', '.docx', '.doc', '.txt'];
    const fileExtension = file.originalname.toLowerCase().slice(-4);
    
    if (allowedTypes.includes(file.mimetype) || allowedExtensions.some(ext => file.originalname.toLowerCase().endsWith(ext))) {
      cb(null, true);
    } else {
      cb(new Error('Format non supporté. Utilisez PDF, DOCX, DOC ou TXT.'));
    }
  }
});

// Routes
app.get('/', (req, res) => {
  res.sendFile(__dirname + '/frontend.html');
});

// Route d'évaluation avec fichier OU texte
app.post('/evaluate', upload.single('file'), async (req, res) => {
  try {
    let cvText = '';
    
    if (req.file) {
      // Extraire le texte du fichier
      cvText = await extractTextFromFile(req.file);
    } else if (req.body.text) {
      // Utiliser le texte direct
      cvText = req.body.text;
    } else {
      return res.status(400).json({
        error: 'Fournissez un fichier ou collez le texte du CV'
      });
    }
    
    // Validation
    cvText = cvText.trim();
    if (cvText.length < 50) {
      return res.status(400).json({
        error: 'Le CV doit contenir au moins 50 caractères'
      });
    }
    
    console.log(`📝 Évaluation d'un CV (${cvText.length} caractères)...`);
    
    // Évaluer avec OpenAI
    const evaluation = await evaluateCVWithOpenAI(cvText);
    
    // Extraire le score
    const scoreMatch = evaluation.match(/SCORE_TOTAL:\s*(\d+)\/100/i);
    const score = scoreMatch ? parseInt(scoreMatch[1]) : 0;
    
    res.json({
      success: true,
      score: score,
      evaluation: evaluation,
      charCount: cvText.length,
      source: req.file ? 'file' : 'text'
    });
    
  } catch (error) {
    console.error('❌ Erreur:', error.message);
    res.status(500).json({
      error: error.message || 'Erreur lors de l\'évaluation'
    });
  }
});

// Fonction pour extraire le texte des fichiers
async function extractTextFromFile(file) {
  const { buffer, mimetype, originalname } = file;
  
  try {
    // Pour les fichiers TXT
    if (mimetype === 'text/plain' || originalname.toLowerCase().endsWith('.txt')) {
      return buffer.toString('utf-8');
    }
    
    // Pour les PDF
    if (mimetype === 'application/pdf' || originalname.toLowerCase().endsWith('.pdf')) {
      return await extractTextFromPDF(buffer);
    }
    
    // Pour les DOCX
    if (mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' || 
        originalname.toLowerCase().endsWith('.docx')) {
      return await extractTextFromDOCX(buffer);
    }
    
    // Pour les DOC (ancien format Word)
    if (mimetype === 'application/msword' || originalname.toLowerCase().endsWith('.doc')) {
      throw new Error('Le format .doc (Word 97-2003) n\'est pas supporté. Veuillez le convertir en .docx ou .pdf');
    }
    
    throw new Error(`Format de fichier non supporté: ${mimetype}`);
    
  } catch (error) {
    throw new Error(`Impossible de lire le fichier: ${error.message}`);
  }
}

// Fonction d'extraction PDF avec pdf-parse
async function extractTextFromPDF(buffer) {
  try {
    const data = await pdf(buffer);
    let text = data.text;
    
    // Nettoyer le texte
    text = text.replace(/\s+/g, ' ').trim();
    
    if (!text || text.length < 10) {
      throw new Error('Le PDF semble vide ou ne contient pas de texte extractible');
    }
    
    return text;
  } catch (error) {
    throw new Error(`Erreur d'extraction PDF: ${error.message}`);
  }
}

// Fonction d'extraction DOCX avec mammoth
async function extractTextFromDOCX(buffer) {
  try {
    const result = await mammoth.extractRawText({ buffer: buffer });
    let text = result.value;
    
    // Messages d'avertissement
    const messages = result.messages;
    if (messages && messages.length > 0) {
      console.log('⚠️ Avertissements mammoth:', messages);
    }
    
    // Nettoyer le texte
    text = text.replace(/\n\s*\n/g, '\n\n').trim();
    
    if (!text || text.length < 10) {
      throw new Error('Le fichier DOCX semble vide ou ne contient pas de texte');
    }
    
    return text;
  } catch (error) {
    throw new Error(`Erreur d'extraction DOCX: ${error.message}`);
  }
}

// Fonction d'évaluation OpenAI
async function evaluateCVWithOpenAI(cvText) {
  const prompt = `Tu es un expert en recrutement formé aux standards Harvard. 

Évalue ce CV sur 100 points selon ces 9 critères précis:

1. STRUCTURE & FORMAT (20 pts)
2. STYLE & LISIBILITÉ (15 pts)  
3. VERBES D'ACTION & IMPACT (15 pts)
4. QUANTIFICATION & RÉSULTATS (10 pts)
5. PERTINENCE & PROFONDEUR EXPÉRIENCE (15 pts)
6. ÉDUCATION (10 pts)
7. LEADERSHIP & ACTIVITÉS EXTRA (5 pts)
8. COMPÉTENCES & LANGUES (5 pts)
9. LISIBILITÉ INTERNATIONALE (5 pts)

FORMAT DE RÉPONSE STRICTEMENT OBLIGATOIRE (en français):

SCORE_TOTAL: [score]/100

DÉTAIL DES NOTES:
1. Structure & Format: [note]/20 - [justification courte]
2. Style & Lisibilité: [note]/15 - [justification courte]
3. Verbes d'action & Impact: [note]/15 - [justification courte]
4. Quantification & Résultats: [note]/10 - [justification courte]
5. Pertinence & Profondeur: [note]/15 - [justification courte]
6. Éducation: [note]/10 - [justification courte]
7. Leadership & Activités: [note]/5 - [justification courte]
8. Compétences & Langues: [note]/5 - [justification courte]
9. Lisibilité Internationale: [note]/5 - [justification courte]

INTERPRÉTATION DU SCORE:
[90-100: Excellent - Niveau international]
[75-89: Très bien - Structure solide]
[60-74: Correct - Potentiel à développer]
[<60: À améliorer - Travail nécessaire]

POINTS FORTS:
• [Point fort 1]
• [Point fort 2]
• [Point fort 3]

POINTS À AMÉLIORER:
• [Amélioration 1]
• [Amélioration 2]
• [Amélioration 3]

RECOMMANDATIONS PRATIQUES:
1. [Recommandation 1]
2. [Recommandation 2]
3. [Recommandation 3]
4. [Recommandation 4]
5. [Recommandation 5]

CV À ÉVALUER:
${cvText.substring(0, 8000)}`;

  const response = await openai.chat.completions.create({
    model: "gpt-3.5-turbo",
    messages: [
      {
        role: "system",
        content: "Tu es un évaluateur de CV strict, objectif et professionnel. Suis exactement le format demandé."
      },
      {
        role: "user",
        content: prompt
      }
    ],
    temperature: 0.3,
    max_tokens: 2000
  });

  return response.choices[0].message.content;
}

// Route de test
app.get('/test-extract', (req, res) => {
  res.json({
    status: 'ok',
    supported: ['PDF', 'DOCX', 'TXT'],
    libraries: ['pdf-parse', 'mammoth']
  });
});

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'CV Evaluator API',
    openai: process.env.OPENAI_API_KEY ? 'configured' : 'missing',
    timestamp: new Date().toISOString(),
    features: ['PDF extraction', 'DOCX extraction', 'OpenAI evaluation']
  });
});

// Démarrer le serveur
app.listen(PORT, () => {
  console.log(`
  ╔══════════════════════════════════════════════════════╗
  ║  🚀 CV Evaluator - Support complet                  ║
  ║  URL: http://localhost:${PORT}                      ║
  ╚══════════════════════════════════════════════════════╝
  
  ✅ Support complet: PDF, DOCX, TXT + Texte collé
  ✅ Extraction texte avec:
     - pdf-parse (PDF)
     - mammoth (DOCX)
  ✅ Évaluation OpenAI directe
  ✅ Aucun stockage permanent
  
  🔧 Test extraction: http://localhost:${PORT}/test-extract
  🔧 Health check: http://localhost:${PORT}/health
  `);
});