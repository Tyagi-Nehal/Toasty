import { numberedRole } from '../lib/speakerPairs.js'

const guides = {
  tmod: {
    objective: 'Host the meeting and connect its segments with one short story. Keep the programme moving and give every role player a clear handoff.',
    steps: [
      {
        title: 'Prepare your theme and introductions',
        items: [
          'Choose a theme and enter it in Roles. Build a story around it. You can use a personal experience or make up a story and present it as fiction. Plan an opening hook, a few short moments you can tell between segments, and a clear lesson to reveal at the end.',
          'Contact each person you’ll introduce individually. Ask how to pronounce their name and what they’re comfortable sharing, such as where they’re from, what they study or do for work, or a detail that connects them to the theme. Confirm each speaker’s exact title and check what their evaluator will say about the project.',
          'Check the agenda with the VPE and coordinate cues with the General Evaluator (GE), the timer and the Table Topics Master. Adjust the length of your story to fit the time available.',
        ],
      },
      {
        title: 'Open and orient the audience',
        items: [
          'Open your story as you would a speech, with a question, an image or a brief scene. Give guests a quick orientation. Ralph C. Smedley organized the first permanent Toastmasters club at the YMCA in Santa Ana, California, on October 22, 1924.',
          'Explain the mission in your own words. Toastmasters International helps people become more effective communicators and leaders. Our club gives members a supportive place to practise those skills, build confidence and grow.',
          'Preview the three main segments. In Prepared Speeches, speakers deliver talks they’ve rehearsed. In Table Topics, participants answer a prompt with little or no preparation. In Evaluation, speakers receive constructive feedback and the GE reviews how the meeting ran.',
          'Introduce the GE briefly and explain that they coordinate the evaluation team and review the meeting as a whole. Hand over for their opening introductions, then resume hosting.',
        ],
      },
      {
        title: 'Run Prepared Speeches',
        items: [
          'For each speech, introduce its evaluator first and invite them up to explain the speech objective and timing. Thank them and let them return to their seat.',
          'Introduce the speaker personally using the details they approved. Save their name for the end and invite them to the stage. If you’re meeting in person and they’re comfortable with a handshake, greet them as they come up. Online, pause until their microphone is ready.',
          'Use the name–title–title–name handoff. For example, “Toastmaster Faizaan, The Day I Was Born. The Day I Was Born, Toastmaster Faizaan. All the best! The stage is yours.”',
        ],
      },
      {
        title: 'Link the segments and close',
        items: [
          'Advance the story in short beats. You can leave a cliffhanger before Table Topics, such as “What he said next changed everything. I’ll come back to that after Table Topics.” Introduce the Table Topics Master and hand over the segment.',
          'When Table Topics ends, pick up the story briefly and invite the GE back to lead Evaluation. Introduce each segment lead when you hand over, and give the speaker your attention while they have the floor.',
          'When Evaluation ends, finish the story and state the moral. Thank the participants, then return the stage to the Presiding Officer for club business and closing.',
        ],
      },
    ],
    sources: [
      { label: 'Toastmasters history', url: 'https://www.toastmasters.org/about/history/our-history' },
      { label: 'Toastmasters club mission', url: 'https://www.toastmasters.org/en-us/about/our-mission' },
      { label: 'Official Toastmaster role guide', url: 'https://www.toastmasters.org/membership/club-meeting-roles/toastmaster' },
      { label: 'What happens at a Toastmasters meeting', url: 'https://www.toastmasters.org/en-us/membership/my-first-meeting' },
    ],
  },
  saa: {
    objective: 'Make the meeting easy to join and ready to start. You welcome attendees, handle logistics and open the floor for the Presiding Officer.',
    steps: [
      {
        title: 'Prepare the room or call',
        items: [
          'Check the agenda and confirm the meeting mode with the VPE. Enter the venue, meeting link or both in Roles as appropriate. Send any access instructions to people who need them.',
          'Arrive early. Set up seating, the lectern, microphones and timing equipment. Online, test host controls, screen sharing and the waiting room. For hybrid meetings, test sound in both directions and agree who will watch the chat.',
          'Ask the Presiding Officer for their preferred introduction and pronunciation. If there is a poll, check the candidates and test the voting link or QR code before the meeting.',
        ],
      },
      {
        title: 'Welcome people and open',
        items: [
          'Greet guests and help them get seated or connected during networking. As the meeting is about to start, check that the Presiding Officer and the timer are ready.',
          'Call the meeting to order and keep instructions brief. For example, “Welcome, everyone. Please silence your phones. If you’re joining online, stay muted until you’re called on. It’s my pleasure to welcome our Presiding Officer, [name].”',
          'Lead the applause and give the floor to the Presiding Officer. Stay available for late arrivals, audio problems and equipment changes without interrupting the speaker.',
        ],
      },
      {
        title: 'Support voting and wrap up',
        items: [
          'If the agenda calls for voting, release the poll at the agreed cue, explain how to vote and close it when the Presiding Officer signals. Share the result with them for the announcement.',
          'After the Presiding Officer adjourns, help with closing networking, return equipment and close the room or call once everyone has finished.',
        ],
      },
    ],
    sources: [{ label: 'Toastmasters Club Leadership Handbook', url: 'https://www.toastmasters.org/resources/club-leadership-handbook' }],
  },
  po: {
    objective: 'Open the formal meeting, handle club business, give the TMOD the floor and return to close the meeting.',
    steps: [
      {
        title: 'Prepare the opening and closing',
        items: [
          'Review the agenda with the SAA and TMOD. Confirm the announcements, any club business or votes, and which items belong at the start or end.',
          'Ask the TMOD for a short introduction and confirm the pronunciation of their name. Check the next meeting details and agree with the SAA on the poll and awards cues.',
        ],
      },
      {
        title: 'Open and hand over to the TMOD',
        items: [
          'Thank the SAA. Welcome members and guests, give guests a brief orientation if needed, and cover the opening business. Invite guest introductions only if the agenda allows time.',
          'Make the transition explicit. For example, “That covers our opening business. To lead today’s programme, please welcome our Toastmaster of the Day, [name].” Lead the applause and hand over to the TMOD.',
        ],
      },
      {
        title: 'Return to close the meeting',
        items: [
          'When the TMOD hands back, thank the role players and guests. Cover remaining business and cue the SAA to run the poll if scheduled. Announce the results or awards when they’re ready.',
          'Share the next meeting details, invite guests to stay for networking and formally adjourn. For example, “Thank you for joining us. Our next meeting is [date and time]. This meeting is adjourned.” The SAA can then help with the room or call close.',
        ],
      },
    ],
    sources: [{ label: 'Toastmasters Club Leadership Handbook', url: 'https://www.toastmasters.org/resources/club-leadership-handbook' }],
  },
  ge: {
    objective: 'Lead Evaluation and help the club improve how the whole meeting runs. Observe the opening, handoffs, reports and evaluation quality from start to finish.',
    steps: [
      {
        title: 'Prepare your evaluation team',
        items: [
          'Check the agenda and confirm each speaker–evaluator pairing. Ask evaluators to review their speaker’s objectives and evaluation form, and agree how long each report will be.',
          'Contact the Timer, Ah-Counter, Grammarian and Listener individually. Confirm their names and introductions, the order of their reports and anything unusual about timing or the format.',
          'Prepare a page for notes on the room or call, guest welcome, pace, transitions and feedback. Leave room to record the moment and its effect so your report can use examples.',
        ],
      },
      {
        title: 'Introduce the team and observe',
        items: [
          'At the first handoff from the TMOD, explain the purpose of Evaluation. For example, “Our team will track timing, fillers, language and listening. I’ll bring those reports together and share feedback on how the meeting worked.”',
          'Introduce each support-role holder briefly and let them explain their function when the agenda calls for it. Return the floor to the TMOD after the team introductions.',
          'Take notes throughout the meeting, including on whether role holders explained their duties, how transitions felt and whether evaluators addressed their speakers’ project goals.',
        ],
      },
      {
        title: 'Lead Evaluation and return to the TMOD',
        items: [
          'When invited back, call the individual evaluators and support-role reporters in agenda order. Introduce the next person by name and ask for the floor back after each contribution.',
          'Give specific feedback on the meeting. For example, “Reading the Table Topics prompt before calling a name gave the audience time to think. Next time, a brief pause between prompts would make the handoffs clearer.” Prioritize one or two improvements the club can try.',
          'Thank the evaluation team and return the floor to the TMOD. For example, “That concludes our evaluation segment. Back to you, [name].”',
        ],
      },
    ],
    sources: [
      { label: 'Official General Evaluator role guide', url: 'https://www.toastmasters.org/membership/club-meeting-roles/general-evaluator' },
      { label: 'Leading the evaluation team', url: 'https://www.toastmasters.org/magazine/magazine-issues/2020/july/the-general-evaluator' },
    ],
  },
  ttm: {
    objective: 'Run an inviting Table Topics session that gives participants practice organizing and delivering a short answer on the spot.',
    steps: [
      {
        title: 'Prepare prompts and timing',
        items: [
          'Write more prompts than you expect to use. Choose short, open-ended questions that people can answer without specialist knowledge. Connect them to the theme where it helps and avoid questions that require sensitive personal disclosures.',
          'Confirm the segment length and individual time range with the Timer. Check who already has a speaking role and how you’ll record names or topics if the club votes.',
        ],
      },
      {
        title: 'Explain and run the segment',
        items: [
          'Thank the TMOD and explain Table Topics in one or two sentences. For example, “I’ll read a prompt and invite someone to speak. Use the timer’s signals, and feel free to pass if you’d prefer to listen.” State the agreed time range.',
          'Read each prompt clearly, then invite someone by name. Prioritize people who haven’t had much time to speak and give guests an invitation they can decline. Repeat the prompt if asked and give the participant a moment to collect their thoughts.',
          'Thank each speaker and lead applause. Keep your own reactions short. Watch the clock, stop introducing prompts when the segment is nearly over, and keep a list of participants for any vote.',
        ],
      },
      {
        title: 'Close and hand back',
        items: [
          'Thank everyone who participated. If there’s a vote, confirm names and timing with the SAA and Timer. Then say, “That’s the end of Table Topics. Back to our Toastmaster of the Day, [name].”',
        ],
      },
    ],
    sources: [{ label: 'Official Topicsmaster role guide', url: 'https://www.toastmasters.org/membership/club-meeting-roles/topicsmaster.aspx' }],
  },
  speaker: {
    objective: 'Deliver your prepared Pathways speech within the project time and ask for feedback that helps you practise your next skill.',
    steps: [
      {
        title: 'Prepare the speech and brief your team',
        items: [
          'Read the project objective and time range first. Write one sentence that captures what the audience should take away. Build an opening, a few supporting ideas and a closing that brings the audience back to that takeaway.',
          'Rehearse aloud with a timer, including pauses and any slides or props. Check microphone, screen sharing and presentation needs with the SAA before the meeting.',
          'Save your title, pathway, level and project number in Roles. Attach the project’s evaluation PDF. Give the TMOD your exact title, pronunciation and a short introduction. Tell your evaluator the objective and where you’d like feedback, such as whether a transition made your argument easy to follow.',
        ],
      },
      {
        title: 'Deliver your speech',
        items: [
          'Wait for the evaluator’s guidelines and the TMOD’s introduction. Take a breath, face the audience and start with your prepared opening. For example, “What would you do if you had one minute to change someone’s mind?”',
          'Use the timing signals you agreed on, leave time for your closing and finish on your last thought. Acknowledge the audience and hand the stage back to the TMOD, who introduces the next item.',
        ],
      },
      {
        title: 'Use your evaluation',
        items: [
          'Listen for both the strengths and the next steps in your evaluator’s report. Ask for clarification afterward and download the completed PDF from Roles when it arrives. Pick one suggestion to try in your next rehearsal.',
        ],
      },
    ],
    sources: [
      { label: 'Official Meeting Speaker role guide', url: 'https://www.toastmasters.org/membership/club-meeting-roles/meeting-speaker' },
      { label: 'Getting useful feedback on your speech', url: 'https://www.toastmasters.org/magazine/magazine-issues/2025/feb/navigating-feedback-on-your-speeches' },
    ],
  },
  evaluator: {
    objective: 'Help your paired speaker improve through specific verbal and written feedback tied to the speech, its Pathways objective and the speaker’s own goals.',
    steps: [
      {
        title: 'Prepare with your speaker',
        items: [
          'In Roles, check which speaker you’re paired with. Confirm the exact title, pathway, level, project objective and time range. Download and read the project evaluation PDF or ask the speaker for it if they haven’t attached it.',
          'Ask what the speaker wants the audience to take away and what skill they’re working on. For a follow-up speech, ask what feedback they chose to apply. Confirm your evaluation slot with the GE and Timer.',
        ],
      },
      {
        title: 'Explain the guidelines and listen',
        items: [
          'When the TMOD calls you before the speech, give the audience the objective and time range. For example, “This project asks [name] to organize a speech around one clear purpose. Their time range is [minimum] to [maximum] minutes. Back to our TMOD.” Let the TMOD introduce the speaker.',
          'Listen for the project goals and capture a few moments you can describe accurately. Write down what happened, how it landed for you and one improvement the speaker could test. Use the project form to cover criteria you may not have time to mention aloud.',
        ],
      },
      {
        title: 'Choose a feedback method',
        items: [
          'Sandwich method. Start with a specific strength and its effect, offer a practical improvement, and end with a genuine strength or encouragement. For example, “Your opening question made me curious. Try pausing after it to give us time to think. The story you told next gave that question real weight.”',
          'Producer feedback. Offer a concrete delivery or writing change the speaker can try. Before-and-after demonstrations can make the difference audible. For example, repeat a rushed line at its original pace, then show how a short pause makes the key phrase stand out.',
          'Consumer feedback. Describe how the speech landed for you as a listener. This can be especially useful when you can explain the effect more confidently than prescribe a fix. For example, “I understood the dilemma in the opening, but I lost track of which option you supported until the last example.”',
          'You can combine these approaches. Use the sandwich as a structure if it helps, and choose between a technique suggestion and an audience reaction for each point. Make the main recommendation easy to hear.',
        ],
      },
      {
        title: 'Deliver the evaluation and hand back',
        items: [
          'When the GE calls you, thank the speaker and name the objective you were listening for. Give a specific strength, one or two useful next steps, and a short closing that reinforces what they can build on. Describe your own observations and keep sensitive feedback for a private conversation.',
          'Finish within the agreed time and return the floor to the GE. Complete the written form and submit the PDF in Roles. If the speaker asks, explain an example or help them turn a suggestion into a rehearsal exercise.',
        ],
      },
    ],
    sources: [
      { label: 'Official Evaluator role guide', url: 'https://www.toastmasters.org/membership/club-meeting-roles/evaluator' },
      { label: 'The sandwich method', url: 'https://www.toastmasters.org/magazine/magazine-issues/2023/july/evaluations' },
      { label: 'Producer and consumer feedback', url: 'https://toastmasters.org/magazine/magazine-issues/2021/mar/learning-to-evaluate-everybody' },
      { label: 'Before-and-after demonstrations', url: 'https://www.toastmasters.org/magazine/magazine-issues/2021/jan/toolbox-my-first-evaluation' },
    ],
  },
  timer: {
    objective: 'Help participants speak within their allotted time and give the GE a clear record of actual durations.',
    steps: [
      {
        title: 'Prepare equipment and your timing sheet',
        items: [
          'Get the stopwatch and signal cards or lights from the SAA, or test the online signals. Confirm that speakers can see them. Agree on a backup if someone can’t see the signal.',
          'List prepared speakers, evaluators and Table Topics participants as they’re called. Confirm the time range for each item with the agenda and role leads, since projects and clubs can use different ranges.',
        ],
      },
      {
        title: 'Explain the signals and keep time',
        items: [
          'When the GE introduces you, show the signals and say what each means. For example, “For a five-to-seven-minute speech, I’ll show green at five minutes, yellow at six, and red at seven. Check with me if your project has a different time.” Return the floor to the GE.',
          'Start and stop the watch according to the club’s timing rules. Signal at the agreed thresholds without interrupting, record each person’s actual duration and reset before the next participant. Alert the host discreetly if the agenda is slipping.',
        ],
      },
      {
        title: 'Report and hand back',
        items: [
          'When the GE asks, read the names and durations clearly, grouped by segment. Flag timing exceptions if needed for voting, using the club’s eligibility rules.',
          'Say, “That’s my timing report. Back to our General Evaluator.” After the meeting, return the timing equipment to the SAA.',
        ],
      },
    ],
    sources: [{ label: 'Official Timer role guide', url: 'https://www.toastmasters.org/Membership/Club%20Meeting%20Roles/Timer' }],
  },
  'ah-counter': {
    objective: 'Help speakers notice habitual fillers and repetitions so they can practise more deliberate pauses.',
    steps: [
      {
        title: 'Prepare a simple tally',
        items: [
          'Make a row for each contributor and columns for fillers you can track consistently, such as “um,” “ah,” repeated openings and words like “so” when used as a habit. Confirm which segments the club asks you to cover.',
          'Decide how to distinguish a filler from a word that belongs in the sentence. For example, count a repeated “like” used to buy time and leave it out when someone says “I like that idea.”',
        ],
      },
      {
        title: 'Introduce the role and listen',
        items: [
          'When the GE calls on you, explain your role in one sentence. For example, “I’ll listen for filler sounds and repeated words so we can spot habits and practise pausing.” Return the floor to the GE.',
          'Tally quietly and mark doubtful examples separately. Look for patterns such as fillers at the start of an answer or during a transition. Apply the same criteria across speakers.',
        ],
      },
      {
        title: 'Give the report and hand back',
        items: [
          'Share a short, factual report when called. For example, “I heard four ‘ums’ during the transitions. A silent breath before the next point could help.” Recognize clean delivery where you heard it, and avoid imitating a speaker for laughs.',
          'End with, “That’s my Ah-Counter report. Back to the General Evaluator.”',
        ],
      },
    ],
    sources: [{ label: 'Official Ah-Counter role guide', url: 'https://www.toastmasters.org/Membership/Club-Meeting-Roles/Ah-Counter' }],
  },
  grammarian: {
    objective: 'Help the club notice effective language, learn a usable new word and improve clarity with respectful feedback.',
    steps: [
      {
        title: 'Prepare the Word of the Day',
        items: [
          'Choose a word people could naturally use in conversation. Verify its meaning and pronunciation, then prepare its part of speech and an example sentence. Enter the word and meaning in Roles and have a card, slide or chat message ready.',
          'Prepare a sheet to tally uses of the word and note effective phrases or language choices that affected clarity. Include enough context to explain your examples accurately.',
        ],
      },
      {
        title: 'Present the word and track language',
        items: [
          'When the GE introduces you, say the word, define it and use it in a sentence. For example, “Our word is ‘resilient,’ meaning able to recover after a setback. A resilient team can learn from a difficult rehearsal.” Invite people to try it and return the floor to the GE.',
          'Listen for correct uses of the word and strong language such as imagery, precise verbs or memorable phrasing. If you hear a recurring issue, note a clearer alternative without treating accents or dialect differences as errors.',
        ],
      },
      {
        title: 'Report and hand back',
        items: [
          'Tell the audience how the word was used, share a couple of memorable examples and suggest a clearer wording where it matters. Keep the report focused on helping people communicate.',
          'Close with, “That’s my Grammarian report. Back to the General Evaluator.”',
        ],
      },
    ],
    sources: [{ label: 'Official Grammarian role guide', url: 'https://www.toastmasters.org/membership/club-meeting-roles/grammarian' }],
  },
  listener: {
    objective: 'Practise active listening and help the audience recall useful ideas or memorable moments from the meeting.',
    steps: [
      {
        title: 'Confirm the format and prepare',
        items: [
          'Ask the GE whether the club wants a short recap, a listener quiz or a mix. Confirm your time limit and whether answers should be spoken or shared in chat.',
          'Set up a note sheet by segment. Capture enough context to check your answers and choose details attendees could reasonably have heard.',
        ],
      },
      {
        title: 'Explain what you’ll do and listen',
        items: [
          'When introduced, say, “I’ll listen for memorable moments across the meeting and share a few at the end.” If you’re running a quiz, invite people to listen for details. Return the floor to the GE.',
          'Record a mix of details from prepared speeches, Table Topics and the rest of the programme. For a quiz, write questions as you go and confirm each answer from your notes. Skip sensitive details and trick questions.',
        ],
      },
      {
        title: 'Share takeaways and hand back',
        items: [
          'When the GE calls you, share a few brief takeaways or ask one question at a time. For example, “What did the first speaker say they packed for their first trip?” Give people a moment to answer and offer a hint if needed.',
          'Thank the audience and close with, “That’s my Listener report. Back to our General Evaluator.”',
        ],
      },
    ],
  },
}

const customGuide = {
  objective: 'Check with the VPE or TMOD about what this meeting-specific role covers.',
  steps: [
    { title: 'Before the meeting', items: ['Confirm what you’re responsible for, your time limit and whether you need notes, slides or equipment. Ask who will introduce you and who gets the floor afterward.'] },
    { title: 'During the meeting', items: ['Wait for your cue. Thank the person who introduced you, briefly explain what you’ll do, then carry out the agreed task within your slot.'] },
    { title: 'Hand back the floor', items: ['Close with a short takeaway or any result the audience needs. Hand over to the role holder you agreed on, such as “That completes my part. Back to you, [name].”'] },
  ],
}

export function getRoleGuide(roleId) {
  const key = numberedRole(roleId)?.kind ?? roleId
  return Object.hasOwn(guides, key) ? guides[key] : customGuide
}
