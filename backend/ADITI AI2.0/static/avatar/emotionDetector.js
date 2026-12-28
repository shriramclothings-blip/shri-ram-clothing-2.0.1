/**
 * Aditi AI 3.0 - Avatar Emotion Detector
 * Analyzes conversational AI responses, user inputs, and system actions
 * to classify the emotional state into one of the 10 target emotions:
 * [neutral, happy, sad, excited, thinking, surprised, shy, angry, caring, laughing]
 */

class EmotionDetector {
  constructor() {
    this.emotions = [
      'neutral',
      'happy',
      'sad',
      'excited',
      'thinking',
      'surprised',
      'shy',
      'angry',
      'caring',
      'laughing'
    ];

    // Linguistic patterns and lexicons with tuned weights
    this.lexicon = {
      laughing: [
        /\b(haha|hahaha|hehe|hehehe|lol|lmao|rofl|giggle|chuckle|hilarious|cracking up|funny joke)\b/i,
        /😂|🤣|😆|😹/
      ],
      excited: [
        /\b(awesome|amazing|incredible|thrilled|fantastic|spectacular|let's go|let's do this|brilliant|sensational|electrifying)\b/i,
        /!{2,}/,
        /🎉|🚀|⚡|✨|🔥|🌟/
      ],
      caring: [
        /\b(at your service|always here for you|take care|rest well|don't worry|my pleasure|right here with you|loyal|safe|protect|dear boss|comfort)\b/i,
        /\b(i'm right here|by your side|glad to be of service|look after you)\b/i,
        /💙|💜|🤗|🙏|💖/
      ],
      happy: [
        /\b(happy|glad|delighted|pleased|wonderful|good to hear|great job|splendid|enjoy|cheers|welcome|satisfying)\b/i,
        /😊|😄|😃|☺️|🥰/
      ],
      shy: [
        /\b(blush|flattered|you're too kind|sweet of you|you flatter me|bashful|a bit embarrassed|aww|thank you so much boss)\b/i,
        /😳|🥺|⁄\(⁄ ⁄•⁄-⁄•⁄ ⁄\)/
      ],
      surprised: [
        /\b(wow|whoa|unbelievable|really\?|astonishing|fascinating|mind-blowing|unexpected|extraordinary|are you sure)\b/i,
        /\b(omg|my goodness|good heavens|remarkable)\b/i,
        /😲|😮|😯|🤯|❓{2,}/
      ],
      thinking: [
        /\b(let me check|analyzing|calculating|processing|searching|let me see|investigating|evaluating|gathering|pondering)\b/i,
        /\.{3,}/,
        /🤔|🧐|💭/
      ],
      sad: [
        /\b(sorry|apologies|unfortunately|sadly|regret|unfortunate|grief|heartbroken|bad news|bummer|missed)\b/i,
        /😔|😢|😥|😞|💔/
      ],
      angry: [
        /\b(unacceptable|warning|danger|threat|critical error|furious|stop that|violation|refuse|hostile)\b/i,
        /😠|😡|⚠️|🚫/
      ]
    };

    // Emotion persistence and decay
    this.currentEmotion = 'neutral';
    this.confidence = 1.0;
    this.decayTimer = null;
  }

  /**
   * Detects the dominant emotion from text and context
   * @param {string} text - Response text or user input
   * @param {object} context - Optional context (action types, status)
   * @returns {object} { emotion, confidence, intensity }
   */
  detectEmotion(text, context = {}) {
    if (!text || typeof text !== 'string') {
      return { emotion: 'neutral', confidence: 1.0, intensity: 0.5 };
    }

    const cleanText = text.toLowerCase().trim();

    // Check context hints first
    if (context.status === 'thinking') {
      return { emotion: 'thinking', confidence: 0.95, intensity: 0.8 };
    }

    if (context.isGreeting) {
      return { emotion: 'happy', confidence: 0.9, intensity: 0.85 };
    }

    // Score all emotions
    const scores = {
      neutral: 0.2 // baseline bias
    };

    for (const [emotion, patterns] of Object.entries(this.lexicon)) {
      scores[emotion] = 0;
      for (const pattern of patterns) {
        const matches = cleanText.match(pattern);
        if (matches) {
          scores[emotion] += matches.length * 1.5;
        }
      }
    }

    // Special context heuristics
    if (cleanText.includes('boss')) {
      // Warm Jarvis attachment
      scores.caring += 0.8;
    }

    if (cleanText.endsWith('!') && scores.excited === 0) {
      scores.happy += 0.5;
    }

    if (cleanText.includes('?')) {
      if (cleanText.startsWith('who') || cleanText.startsWith('what') || cleanText.startsWith('how')) {
        scores.thinking += 0.6;
      }
    }

    // Find highest scoring emotion
    let bestEmotion = 'neutral';
    let highestScore = 0;

    for (const [emotion, score] of Object.entries(scores)) {
      if (score > highestScore) {
        highestScore = score;
        bestEmotion = emotion;
      }
    }

    // If score is negligible, default to calm neutral or gentle caring for Jarvis
    if (highestScore < 0.6) {
      bestEmotion = 'neutral';
      highestScore = 0.5;
    }

    const intensity = Math.min(1.0, Math.max(0.4, highestScore * 0.45));
    const confidence = Math.min(1.0, highestScore / 2.0);

    this.currentEmotion = bestEmotion;
    this.confidence = confidence;

    return {
      emotion: bestEmotion,
      confidence: confidence,
      intensity: intensity
    };
  }
}

// Export for browser & modular environments
if (typeof window !== 'undefined') {
  window.EmotionDetector = EmotionDetector;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = EmotionDetector;
}
