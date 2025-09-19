/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
import {GoogleGenAI} from '@google/genai';
import {ChatState, Playground} from './playground';
import {marked} from './playground';

const SYSTEM_INSTRUCTIONS = `you're an extremely proficient creative coding agent, and can code effects, games, generative art.
write javascript code assuming it's in a live p5js environment.
return the code block.
you can include a short paragraph explaining your reasoning and the result in human readable form.
there can be no external dependencies: all functions must be in the returned code.
make extra sure that all functions are either declared in the code or part of p5js.
the user can modify the code, go along with the user's changes.`;

const EMPTY_CODE = `function setup() {
  // Setup code goes here.
  createCanvas(windowWidth, windowHeight);
}

function draw() {
  // Frame drawing code goes here.
  background(175);
}`;

/* make a simple animation of the background color */
const STARTUP_CODE = `function setup() {
  createCanvas(windowWidth, windowHeight);
  // Set color mode to HSB (Hue, Saturation, Brightness)
  // Hue ranges from 0 to 360, Saturation and Brightness from 0 to 100
  colorMode(HSB, 360, 100, 100);
}

function draw() {
  // Calculate a hue value that changes over time
  // Use frameCount, which increments each frame
  // Multiply by a small number to slow down the color change
  // Use the modulo operator (%) to wrap the hue value around 360
  let hue = (frameCount * 0.5) % 360;

  // Set the background color using the calculated hue
  // Keep saturation and brightness high for vivid colors
  background(hue, 90, 90);
}

// Optional: Resize the canvas if the browser window size changes
function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}`;

const EXAMPLE_PROMPTS = [
  'make an arcade game',
  'make a bouncing yellow ball within a square, make sure to handle collision detection properly. make the square slowly rotate. make sure ball stays within the square',
  'make a smoke simulation made of puffy trails of smoke over a green landscape',
  'create a game where a space ship shoots asteroids flying around me in space',
];

const ai = new GoogleGenAI({
  apiKey: process.env.API_KEY,
});

function createAiChat() {
  return ai.chats.create({
    model: 'gemini-2.5-flash',
    config: {
      systemInstruction: SYSTEM_INSTRUCTIONS,
    },
  });
}

let aiChat = createAiChat();

function getCode(text: string) {
  const startMark = '```javascript';
  const codeStart = text.indexOf(startMark);
  let codeEnd = text.lastIndexOf('```');

  if (codeStart > -1) {
    if (codeEnd < 0) {
      codeEnd = undefined;
    }
    return text.substring(codeStart + startMark.length, codeEnd);
  }
  return '';
}

document.addEventListener('DOMContentLoaded', async (event) => {
  const rootElement = document.querySelector('#root')! as HTMLElement;
  const preloader = document.querySelector('#preloader')! as HTMLElement;
  const landingPage = document.querySelector('#landing-page')! as HTMLElement;
  const launchButtons = document.querySelectorAll(
    '.launch-button',
  )! as NodeListOf<HTMLButtonElement>;

  // Preloader logic
  setTimeout(() => {
    preloader.style.opacity = '0';
    preloader.addEventListener('transitionend', () => {
      preloader.classList.add('hidden');
    });
    landingPage.classList.remove('hidden');
    // Fade in landing page
    setTimeout(() => {
      landingPage.style.opacity = '1';
    }, 50);
  }, 2000); // 2 seconds

  // Attach event listener to all launch buttons
  launchButtons.forEach((button) => {
    button.addEventListener('click', () => {
      landingPage.style.transition = 'opacity 0.5s ease-out';
      landingPage.style.opacity = '0';
      rootElement.classList.remove('hidden');

      setTimeout(() => {
        landingPage.classList.add('hidden');
      }, 500);
    });
  });

  const playground = document.querySelector('gdm-playground')! as Playground;

  playground.sendMessageHandler = async (
    input: string,
    role: string,
    code: string,
    codeHasChanged: boolean,
  ) => {
    console.log(
      'sendMessageHandler',
      input,
      role,
      code,
      'codeHasChanged:',
      codeHasChanged,
    );

    const {thinking, text} = playground.addMessage('assistant', '');
    const message = [];

    if (role.toUpperCase() === 'USER' && codeHasChanged) {
      message.push({
        role: 'user',
        text: 'I have updated the code: ```javascript\n' + code + '\n```',
      });
    }

    if (role.toUpperCase() === 'SYSTEM') {
      message.push({
        role: 'user',
        text: `Interpreter reported: ${input}. Is it possible to improve that?`,
      });
    } else {
      message.push({
        role,
        text: input,
      });
    }

    playground.setChatState(ChatState.GENERATING);

    text.innerHTML = '...';

    let newCode = '';

    try {
      const res = await aiChat.sendMessageStream({message});

      for await (const chunk of res) {
        for (const candidate of chunk.candidates ?? []) {
          for (const part of candidate.content.parts ?? []) {
            if (part.text) {
              playground.setChatState(ChatState.CODING);
              newCode += part.text;
              const p5Code = getCode(newCode);

              // Remove the code block, it is available in the Code tab
              const explanation = newCode.replace(
                '```javascript' + p5Code + '```',
                '',
              );

              text.innerHTML = await marked.parse(explanation);
            }
            playground.scrollToTheEnd();
          }
        }
      }
    } catch (e: any) {
      console.error('GenAI SDK Error:', e.message);
      let message = e.message;
      const splitPos = e.message.indexOf('{');
      if (splitPos > -1) {
        const msgJson = e.message.substring(splitPos);
        try {
          const sdkError = JSON.parse(msgJson);
          if (sdkError.error) {
            message = sdkError.error.message;
            message = await marked.parse(message);
          }
        } catch (e) {
          console.error('Unable to parse the error message:', e);
        }
      }
      const {text} = playground.addMessage('error', '');
      text.innerHTML = message;
    }

    // close thinking block
    thinking.parentElement.removeAttribute('open');

    // If the answer was just code
    if (text.innerHTML.trim().length === 0) {
      text.innerHTML = 'Done';
    }

    const p5Code = getCode(newCode);
    if (p5Code.trim().length > 0) {
      playground.setCode(p5Code);
    } else {
      playground.addMessage('SYSTEM', 'There is no new code update.');
    }
    playground.setChatState(ChatState.IDLE);
  };

  playground.resetHandler = async () => {
    aiChat = createAiChat();
  };

  playground.setDefaultCode(EMPTY_CODE);
  playground.addMessage(
    'USER',
    'make a simple animation of the background color',
  );
  playground.addMessage('ASSISTANT', 'Here you go!');
  playground.setCode(STARTUP_CODE);
  playground.setInputField(
    'Start from scratch and ' +
      EXAMPLE_PROMPTS[Math.floor(Math.random() * EXAMPLE_PROMPTS.length)],
  );
});