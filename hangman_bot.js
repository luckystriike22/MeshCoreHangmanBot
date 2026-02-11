import { Constants, NodeJSSerialConnection } from "@liamcottle/meshcore.js";

// Configuration
const SERIAL_PORT = process.env.SERIAL_PORT || "COM3"; // Update this to your device
const CHANNEL_NAME = "#gameroom-limburg";
const MAX_LIVES = 6;

// Word list for hangman
const WORD_LIST = [
  "radio", "antenna", "signal", "frequency", "broadcast",
  "wireless", "network", "meshcore", "channel", "message",
  "computer", "hangman", "limburg", "gameroom",
  "connection", "communication", "protocol", "device", "sensor",
  "elephant", "guitar", "mountain", "orange", "library",
  "dolphin", "rocket", "bridge", "castle", "jungle",
  "planet", "mushroom", "dragon", "thunder", "crystal",
  "lantern", "penguin", "volcano", "garden", 
  "balloon", "diamond", "forest", "hammer", "island",
  "kitchen", "magnet", "puzzle",  "tunnel",
  "blanket", "candle", "feather", "marble", "shadow",
  "anchor", "breeze", "cobweb", "marble", 
  "sunset", "basket", "cherry", "ladder", "silver",
  "button",  "spider",
  "window", "bottle", "finger", "jacket", "mirror",
  "bucket", "frozen", "kitten", "pencil",
  "temple", "camera",
  "trophy", "carpet", "helmet", "muffin", "rabbit",
  "circle", "napkin", "turkey"
];

// Game state
let channelIdx = null; // Will be resolved from CHANNEL_NAME
let gameState = {
  word: "",
  guessedLetters: new Set(),
  failedLetters: new Set(),
  lives: MAX_LIVES,
  isActive: false
};

// Radio ASCII art for different life counts
const radioArt = {
  6: `     
    📡 ~~~~~~📶 6-dB
     |
     |
   /  \\
[ ___ ]`,
  5: `     
    📡 ~~~~~📶 5-dB
     |
     |
   /  \\
[ ___ ]`,
  4: `     
    📡 ~~~~📶 4-dB
     |
     |
   /  \\
[ ___ ]`,
  3: `     
    📡 ~~~📶 3-dB
     |
     |
   /  \\
[ ___ ]`,
  2: `     
     📡 ~~📶 2-dB
     |
     |
   /  \\
[ ___ ]`,
  1: `     
     📡 ~📶 1-dB
     |
     |
   /  \\
[ ___ ]`,
  0: `     
     📡 💀 0-dB
     |
     |
   /  \\
[XXXXX]`
};

// Initialize connection
const connection = new NodeJSSerialConnection(SERIAL_PORT);

// Start a new game
function startNewGame() {
  const randomWord = WORD_LIST[Math.floor(Math.random() * WORD_LIST.length)];
  gameState = {
    word: randomWord.toLowerCase(),
    guessedLetters: new Set(),
    failedLetters: new Set(),
    lives: MAX_LIVES,
    isActive: true
  };
  console.log(`New game started with word: ${gameState.word}`);
}

// Get current word display (e.g., "a.a.." for "alarm" with 'a' guessed)
function getWordDisplay() {
  return gameState.word
    .split("")
    .map(letter => gameState.guessedLetters.has(letter) ? letter : ".")
    .join("");
}

// Check if word is complete
function isWordComplete() {
  return gameState.word.split("").every(letter => gameState.guessedLetters.has(letter));
}

// Generate game status message
function getGameStatus() {
  const failedLettersStr = Array.from(gameState.failedLetters).join("");
  const wordDisplay = getWordDisplay();
  const radio = radioArt[gameState.lives] || radioArt[0];

  let message = "";
  if (failedLettersStr.length > 0) {
    message += `Guessed letters: ${failedLettersStr}\n`;
  }
  message += radio + "\n\n";
  message += wordDisplay;

  return message;
}

// Process a guess
function processGuess(letter) {
  letter = letter.toLowerCase();

  // Check if letter was already guessed
  if (gameState.guessedLetters.has(letter) || gameState.failedLetters.has(letter)) {
    return null; // Ignore duplicate guesses
  }

  // Check if letter is in the word
  if (gameState.word.includes(letter)) {
    gameState.guessedLetters.add(letter);

    // Check for win
    if (isWordComplete()) {
      gameState.isActive = false;
      return "You won!!! I will restart";
    }
  } else {
    gameState.failedLetters.add(letter);
    gameState.lives--;

    // Check for loss
    if (gameState.lives <= 0) {
      gameState.isActive = false;
      return `FAILED! You destroyed the radio!!! I will restart\n\nThe word was: ${gameState.word}`;
    }
  }

  return getGameStatus();
}

// Handle channel messages
async function onChannelMessageReceived(channelMessage) {
  try {
    console.log("Received channel message:", channelMessage);
    var a = await connection.findChannelByName(CHANNEL_NAME);
    if (a) {
      channelIdx = a.channelIdx;
      console.log(`Resolved channel "${CHANNEL_NAME}" to index ${channelIdx}`);
    }else {
      console.error(`Channel "${CHANNEL_NAME}" not found. Please check the channel name and try again.`);
      return;
    }

    const msgChannelIdx = channelMessage.channelIdx;
    const messageText = channelMessage.text;

    // Only respond to messages in the target channel
    if (channelIdx === null || msgChannelIdx !== channelIdx) {
      return;
    }

    console.log(`Received message in ${CHANNEL_NAME} (idx ${channelIdx}): ${messageText}`);

    // Extract actual message content (text format is "🇳🇱|Name|🚗: actual_message")
    let actualMessage = messageText;
    const colonIndex = messageText.indexOf(": ");
    if (colonIndex !== -1) {
      actualMessage = messageText.substring(colonIndex + 2);
    }

    // Trim whitespace and check if it's a single letter guess
    const trimmedText = actualMessage ? actualMessage.trim() : "";
    console.log(`Length: "${trimmedText.length}"`);
    if (trimmedText.length === 1 && /^[a-zA-Z]$/.test(trimmedText)) {
      console.log(`Processing guess: "${trimmedText}"`);
      console.log(`Processing guess: "${gameState.isActive}"`);   
      if (!gameState.isActive) {
        // Start new game if not active
        startNewGame();
      }

      const response = processGuess(trimmedText);

      if (response) {
        console.log("Sending response:", response);
        await connection.sendChannelTextMessage(channelIdx, response);

        // If game ended, start a new one
        if (!gameState.isActive) {
          setTimeout(() => {
            startNewGame();
            connection.sendChannelTextMessage(channelIdx, `New game started!\n\n${getGameStatus()}`);
          }, 3000); // 3 second delay before restart
        }
      }
    }
  } catch (error) {
    console.error("Error handling channel message:", error);
  }
}


connection.on(Constants.PushCodes.MsgWaiting, async () => {
  try {
    const waitingMessages = await connection.getWaitingMessages();

    for (const message of waitingMessages) {
     if (message.channelMessage) {
        await onChannelMessageReceived(message.channelMessage);
      }
    }
  } catch (error) {
    console.error("Error retrieving messages:", error);
  }
});

connection.on("disconnected", () => {
  console.log("Disconnected from Meshcore device");
  // TODO: Implement automatic reconnection
});

connection.on("error", (error) => {
  console.error("Connection error:", error);
});

// Start the bot
console.log("Starting Hangman Bot...");
console.log(`Listening on channel: ${CHANNEL_NAME}`);
console.log(`Serial port: ${SERIAL_PORT}`);

await connection.connect();
