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
    objective: 'Get the room or call ready, welcome people and handle logistics so the meeting can run smoothly.',
    steps: [
      {
        title: 'Before the meeting',
        items: [
          'Confirm the mode and update the venue or meeting link in Roles. Test the sound, timer signals and presentation setup. In a hybrid meeting, check that people in the room and online can hear each other.',
          'Welcome guests, help people get seated or connected, and check how the Presiding Officer would like to be introduced.',
        ],
      },
      {
        title: 'At the meeting',
        items: [
          'Call the room to order at the scheduled start, give any practical instructions and introduce the Presiding Officer.',
          'Stay available for access, audio or room issues. At the end, help restore the room or close the online session after the meeting has finished.',
        ],
      },
    ],
  },
  po: {
    objective: 'Open the formal meeting, handle club business and close the meeting after the TMOD returns the floor.',
    steps: [
      { title: 'Open the meeting', items: ['Welcome members and guests, share brief club announcements and handle the business on the agenda. Confirm the TMOD’s introduction beforehand and hand them the stage.'] },
      { title: 'Close the meeting', items: ['Thank the role players and guests. Coordinate any voting or awards with the SAA, share the next meeting details and adjourn.'] },
    ],
  },
  ge: {
    objective: 'Lead the evaluation segment and give constructive feedback on how the meeting ran.',
    steps: [
      { title: 'Before the meeting', items: ['Confirm who is evaluating each speech. Check in with the Timer, Ah-Counter, Grammarian and Listener about what they will track and report. Ask for a short introduction from each.'] },
      { title: 'During Evaluation', items: ['Introduce your support team when the TMOD first hands over to you. During Evaluation, call on the individual evaluators and report-givers in agenda order.', 'Use specific examples to highlight what worked and suggest one or two realistic improvements to the meeting. Finish on time and return the floor to the TMOD.'] },
    ],
  },
  ttm: {
    objective: 'Lead Table Topics so participants can practise speaking without preparation.',
    steps: [
      { title: 'Prepare prompts', items: ['Write short, open-ended questions tied loosely to the theme. Prepare more than you expect to use and agree on timing signals with the Timer.'] },
      { title: 'Run the segment', items: ['Explain the format and timing. Read each prompt aloud before inviting a participant. Offer opportunities to people who have spoken less, ask guests if they’d like to join, and allow anyone to pass.', 'Thank each participant and keep the segment on schedule. Return the floor to the TMOD when your time is up.'] },
    ],
  },
  speaker: {
    objective: 'Deliver your prepared Pathways speech within its project time and give your evaluator enough context to offer useful feedback.',
    steps: [
      { title: 'Before the meeting', items: ['Save your speech title, pathway, level and project number in Roles. Find the evaluation resource for that project and attach the PDF for your assigned evaluator.', 'Send your exact title and a short introduction to the TMOD. Tell your evaluator your project objective, time range and any specific skill you’d like feedback on. Rehearse to time and test any slides or props.'] },
      { title: 'At the meeting', items: ['Listen for your introduction and the timing cues. After the evaluation, keep the feedback and download the completed form when it’s available.'] },
    ],
  },
  evaluator: {
    objective: 'Help your paired speaker improve through specific verbal and written feedback on their speech and project objective.',
    steps: [
      { title: 'Before the speech', items: ['Check your speaker’s title, pathway, level and project in Roles. Download the evaluation form and ask if there’s a skill they’d like you to focus on. Confirm the timing with the speaker.', 'When the TMOD calls you before the speech, briefly explain the project objective and time range, then return the floor to the TMOD.'] },
      { title: 'Give the evaluation', items: ['Take notes during the speech. In your verbal evaluation, name a specific strength and offer one or two actionable suggestions supported by examples. End with encouragement and stay within your time.', 'Complete the written evaluation and submit the PDF in Roles so your speaker can download it.'] },
    ],
  },
  timer: {
    objective: 'Keep speakers and segment leads aware of time so the meeting can stay on schedule.',
    steps: [
      { title: 'Before timing', items: ['Confirm the time range for each speech, evaluation and Table Topics response. Have a stopwatch and visible signals ready. Show how you’ll signal the minimum time, the midpoint and the maximum.'] },
      { title: 'During the meeting', items: ['Time each speaker, give the agreed signals and record the actual duration. When called, give a concise report with any timing exceptions the club needs for voting.'] },
    ],
  },
  'ah-counter': {
    objective: 'Help participants notice fillers and repeated words that interrupt their delivery.',
    steps: [
      { title: 'Track what you hear', items: ['Explain the sounds and patterns you’ll count, such as “um,” “ah” and habitual repetitions. Keep a tally by speaker and note any recurring patterns.'] },
      { title: 'Give your report', items: ['Share a short, factual report when the GE calls on you. Use a respectful tone and offer one practical technique, such as pausing before the next sentence.'] },
    ],
  },
  grammarian: {
    objective: 'Help the club notice effective language and practise using new vocabulary.',
    steps: [
      { title: 'Prepare the Word of the Day', items: ['Choose a useful word, check its pronunciation and write a short definition and example. Enter the word and meaning in Roles, then introduce it when called.'] },
      { title: 'Listen and report', items: ['Track how people use the word and note effective phrases or recurring language issues. Share a few specific examples with the GE and offer corrections respectfully.'] },
    ],
  },
  listener: {
    objective: 'Practise active listening and help the audience remember key moments from the meeting.',
    steps: [
      { title: 'Listen throughout the meeting', items: ['Write down a few distinctive ideas or details from different segments. If your club runs a listener quiz, prepare short questions with answers you can verify from your notes.'] },
      { title: 'Share your takeaways', items: ['When the GE invites you, share the takeaways or ask the quiz questions. Give people time to respond and keep the report within the agenda slot.'] },
    ],
  },
}

const customGuide = {
  objective: 'Check with the VPE or TMOD about what this meeting-specific role covers.',
  steps: [
    { title: 'Confirm the handoffs', items: ['Ask where your role appears in the agenda, what to prepare, how much time you have and who gets the floor when you finish.'] },
  ],
}

export function getRoleGuide(roleId) {
  const key = numberedRole(roleId)?.kind ?? roleId
  return Object.hasOwn(guides, key) ? guides[key] : customGuide
}
