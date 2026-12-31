/**
 * Level 1 Explorer teacher courses.
 *
 * Source: LessonCloud Teacher Academy draft courses 1.1, 1.2 and 1.3
 * (26 December 2026). Keep the teaching claims cautious, as those drafts do.
 */

import type { AcademyDoc, DocBlock } from './docs';

const p = (text: string): DocBlock => ({ type: 'p', text });
const steps = (...items: string[]): DocBlock => ({ type: 'steps', items });
const list = (...items: string[]): DocBlock => ({ type: 'list', items });
const note = (text: string): DocBlock => ({ type: 'note', text });
const table = (headers: string[], rows: string[][]): DocBlock => ({
  type: 'table',
  headers,
  rows,
});

export const modelTypes = table(
  ['Model type', 'What students can do', 'Question about the heart'],
  [
    ['Static', 'Rotate or zoom in to inspect a fixed structure.', 'Which ventricle has the thicker wall?'],
    ['Animated', 'Play a set sequence to see how parts move.', 'When do the valves open during a heartbeat?'],
    ['Simulated', 'Change an input and observe the result the model calculates.', 'If the heart pumps the same amount per beat, how does doubling the heart rate affect the volume pumped per minute?'],
  ],
);

export const EXPLORER_COURSES: AcademyDoc[] = [
  {
    slug: 'course-1-1',
    title: 'Course 1.1 Your first 3D lesson',
    summary:
      'Plan and run a 10-minute 3D moment on one classroom screen, and say why 3D was the right choice.',
    group: 'Teacher courses',
    audience: 'Any school teacher. No 3D experience needed.',
    related: ['level-1', 'course-1-2', 'model-lab', 'present-a-lesson'],
    practicePath: '/workspace',
    practiceLabel: 'Make a 10-minute lesson on Home',
    sections: [
      {
        heading: 'What this course is',
        blocks: [
          p(
            'This is a two-hour Level 1 Explorer course. By the end, you can plan and run a 10-minute 3D moment in class with one screen, and you can say why 3D was the right choice.',
          ),
          p(
            'The running example is the human heart for secondary science. Each unit shows how to swap in another subject. The practice lesson is recommended. It is not marked.',
          ),
          table(
            ['Unit', 'You will be able to', 'Time'],
            [
              ['1. When 3D helps', 'Decide between 3D and a picture', '20 min'],
              ['2. Choose a good model', 'Check a model before class', '20 min'],
              ['3. Plan ten minutes', 'Plan the five steps', '25 min'],
              ['4. Teach with one screen', 'Lead talk around the model', '20 min'],
              ['5. Look back', 'Improve the lesson with evidence', '15 min'],
              ['Practice and quiz', 'Make a lesson and check your answers', '20 min'],
            ],
          ),
          note(
            'These course drafts describe a quiz pass of 7 out of 10 and certificate wording. This Academy site does not mark a quiz or issue a certificate yet.',
          ),
        ],
      },
      {
        heading: 'How to take this course',
        blocks: [
          steps(
            'Read one unit. Answer the check question before you look at the reason.',
            'Write the heart example in your own subject if you do not teach science.',
            'Do the practice in LessonCloud after Unit 5.',
            'Take the quiz. Count 7 or more as a self-check pass. Use the spare questions if you try again.',
          ),
        ],
      },
      {
        heading: 'Unit 1. When 3D helps',
        blocks: [
          p(
            '3D is a tool for one job: helping students see something that a flat picture hides. If a picture already shows it, use the picture. If a real object is on the table, use that first.',
          ),
          p('What the research used in this course says, in plain words:'),
          list(
            '3D can raise interest. In a three-month Czech study with 565 students, lessons with 3D models and animations were more motivating than lessons with pictures (Teplá et al., 2022).',
            '3D does not always raise marks. In the same study, chemistry scores rose clearly. The rise in biology was too small to be sure of.',
            '3D can help students who find it hard to picture things. A review of 27 experiments found that learners with low spatial ability did better with 3D than with 2D pictures (Höffler, 2010). Later work suggests that students in the middle may gain the most from a good visual (Kühl et al., 2022).',
            'An ordinary screen is enough. A review of virtual reality in science and maths found better results on desktop screens than in headsets (Cromley et al., 2023).',
            'The teacher matters most. In Pakistan, expert videos shown by the teacher on a class screen raised scores. Similar content on students’ own tablets lowered them (Beg et al., 2022). That study used videos, not 3D models.',
          ),
          p('Use 3D when you can say yes to at least one of these three questions:'),
          steps(
            'Is something hidden? For example, the inside of a heart or an engine.',
            'Does direction or position matter? For example, how atoms sit around each other, or which side a river erodes.',
            'Do students mix up the flat drawing with the real thing? For example, reading a cube’s net.',
          ),
          p(
            'If all three answers are no, a photo, a real object, or a drawing on the board will do the job.',
          ),
          note(
            'Check: you are teaching the dates of the Mughal emperors. Is 3D the right choice? No. Nothing is hidden and position does not matter, so a timeline is clearer. A 3D model of a monument could help in a different lesson, about how it was built.',
          ),
        ],
      },
      {
        heading: 'Unit 2. Choose a good model',
        blocks: [
          p('Start with the question you want students to answer. The same topic can call for three different types of model.'),
          modelTypes,
          p(
            'A beautiful model can still teach the wrong thing. Spend five minutes checking it before class. In LessonCloud, open the model in 3D Model Lab or Library and do this check there.',
          ),
          table(
            ['Check', 'Ask yourself', 'Heart example'],
            [
              ['1. Correct', 'Does it match the textbook?', 'Four chambers, with vessels joined to the right ones'],
              ['2. Right level', 'Does it show only what this class needs?', 'Class 10 needs chambers, valves and main vessels, not every small branch'],
              ['3. Honest', 'What is not real: size, colour or missing parts?', 'Blue is a code for blood low in oxygen. Real blood is never blue'],
              ['4. Clear', 'Can the back row see the key part?', 'Turn off extra labels and zoom in'],
              ['5. Allowed', 'May we reuse it, and is the maker credited?', 'Check the licence and keep the credit in the lesson'],
            ],
          ),
          p(
            'Less is more. Extra details that are interesting but off the point can hurt learning. A review of 58 studies found lower scores when such details were added (Sundararajan and Adesope, 2020). Remove spinning effects, background music, and labels you will not use.',
          ),
          p(
            'Pointing helps. Cues such as an arrow, a colour, or a label on the key part gave small to medium gains in a review of cueing studies (Xie et al., 2017). Use one or two hotspots, not ten.',
          ),
          p(
            'Every model simplifies. Say it aloud: “This heart is much bigger than yours, and the colours are a code.” Then ask, “What else might be different from a real heart?”',
          ),
          note(
            'Check: a solar system model shows all planets close together and nearly the same size. You can use it for the order of the planets if you tell students that the sizes and distances are wrong. Do not use it if the lesson is about distance.',
          ),
        ],
      },
      {
        heading: 'Unit 3. Plan ten minutes',
        blocks: [
          p(
            'Do not plan a whole 3D lesson. Plan ten strong minutes inside a normal lesson. The ten-minute plan is LessonCloud’s own design. It combines the findings below. The plan itself has not been tested yet.',
          ),
          table(
            ['Step', 'Time', 'What you do', 'Heart example'],
            [
              ['1. Ask', '1 min', 'Put one question on the board. Keep the model hidden.', 'Why is one side of the heart thicker than the other?'],
              ['2. Predict', '2 min', 'Each student writes a guess, then tells a partner.', 'I think the thick side is... because...'],
              ['3. Explore', '4 min', 'Show the model. Turn it slowly. Stop at two places only.', 'Stop at the left wall, then at the right wall.'],
              ['4. Explain', '2 min', 'Pairs agree on one sentence. Two pairs share it.', 'The left side pumps blood to the whole body, so...'],
              ['5. Check', '1 min', 'Hide the model. Ask one new question.', 'Which side would be thicker in a giraffe, and why?'],
            ],
          ),
          list(
            'A question first gives students a reason to look.',
            'Pair talk works better when students are told to agree on an answer (Tenenbaum et al., 2019).',
            'A final check without the model shows what students can recall. Short classroom quizzes improve learning, and feedback helps (Yang et al., 2021).',
          ),
          table(
            ['Subject', 'Question', 'Two places to stop'],
            [
              ['Maths', 'How many faces does this solid have?', 'The front view, then the hidden back'],
              ['Chemistry', 'Why is a water molecule bent?', 'The oxygen atom, then the angle between the bonds'],
              ['Geography', 'Which bank of this river bend is wearing away?', 'The outer bank, then the inner bank'],
              ['History', 'How did people get water in this stepwell?', 'The steps, then the water level'],
            ],
          ),
          note(
            'Check: a colleague shows the model first and then asks students to predict. What is lost? Students have already seen the answer, so there is nothing to predict and less reason to look closely.',
          ),
        ],
      },
      {
        heading: 'Unit 4. Teach with one screen',
        blocks: [
          p(
            'One screen and one model are enough for a full class, if every student has something to think about. In LessonCloud, use Present for this. Open the lesson once on the classroom screen before class and check it from the back row.',
          ),
          list(
            'Download the lesson, or keep two screenshots ready, in case the internet or the power fails.',
            'Decide your two stopping places and practise reaching them.',
          ),
          p(
            'In one US school, classes that used a moving simulation spent more time discussing the image than classes with still slides, and they gained more. It was a small study and students were not randomly assigned, so treat these talk moves as good ideas, not as proof (Price and Clement, 2013).',
          ),
          table(
            ['Move', 'What it does', 'Say this'],
            [
              ['Orient', 'Helps students know what they see', 'This is the front. Where is the left side of the body?'],
              ['Highlight', 'Points to the part that matters', 'Look only at this wall.'],
              ['Predict', 'Makes students think ahead', 'If I turn it, what will we see?'],
              ['Link', 'Joins cause and effect', 'Thicker wall, so what can it do?'],
              ['Critique', 'Shows the limits of the model', 'What is this model hiding from us?'],
            ],
          ),
          p(
            'After a question, count silently: one, two, three. Rowe found that when teachers waited three seconds or more, students gave longer answers, and more students joined in (Rowe, 1987). Turn the model only after someone has answered.',
          ),
          p(
            'Research does not give a clear answer for who should move the model on a shared class screen. Start by moving it yourself. Then invite one student to turn it while the class gives directions: “Left. Stop. Zoom in.”',
          ),
          note(
            'Check: you ask a question and nobody answers for two seconds. Keep waiting. If there is still silence, ask students to tell a partner first, and then ask again.',
          ),
        ],
      },
      {
        heading: 'Unit 5. Look back and improve',
        blocks: [
          p(
            'Enjoyment is easy to see and learning is not. Students may love a 3D lesson and still learn little from it, so check both.',
          ),
          steps(
            'The exit sentence. Before leaving, each student finishes: “The left wall is thicker because...”',
            'The new case. Students answer a question you did not teach, such as the giraffe.',
            'The next-week check. Ask the same question seven days later, without the model.',
          ),
          p(
            'Sort the exit sentences into three piles: got it, nearly, not yet. If the “not yet” pile is the largest, teach the idea again in a different way.',
          ),
          p(
            'Students may be excited because 3D is new. The Czech researchers warned that novelty may have lifted their early results (Teplá et al., 2022). Judge the third 3D lesson, not the first.',
          ),
          p('Write four lines after class:'),
          list(
            'The question I asked was...',
            'Most students predicted...',
            'After the model, they could explain...',
            'Next time I will change...',
          ),
          note(
            'Check: students clapped, but half of the exit sentences were wrong. The lesson is not a success yet. Interest was high, so you have a good start. Teach the main idea again, and check it again.',
          ),
        ],
      },
      {
        heading: 'Practice in LessonCloud',
        blocks: [
          p('Do this after Unit 5. It takes about 10 minutes. Use a lesson you will really teach.'),
          steps(
            'Pick a topic for the next two weeks. Use the three-question test.',
            'On Home, write a prompt such as: “Class 10, human heart, 10 minutes, one question: why is the left wall thicker?”',
            'In the planner, choose a model and use the five-point check.',
            'Cut the lesson to five steps and two stopping places.',
            'Practise it once aloud with a timer. Present it as you would in class.',
          ),
        ],
      },
      {
        heading: 'Quiz',
        blocks: [
          p(
            'The draft course uses ten questions and a pass mark of 7. Try these without looking at the answers. Then read the reason.',
          ),
          list(
            '1. Which topic most needs a 3D model? A. Spelling of new science words. B. The way atoms are arranged in a crystal. C. The order of events in a story. D. The meaning of a poem.',
            '2. In the Czech study, what happened to marks when 3D was used? A. They rose clearly in every subject. B. They fell in every subject. C. They rose clearly in chemistry, but biology was not certain. D. They were not tested.',
            '3. What did the Pakistan study of classroom videos and tablets suggest? A. Content works best when the teacher leads it. B. Every student needs a tablet. C. Technology can replace the teacher. D. Screens always lower marks.',
            '4. A heart model shows some blood in blue. What should you do? A. Reject the model. B. Say nothing. C. Tell students that blood without oxygen is blue. D. Tell students that blue is only a colour code.',
            '5. Your model has 40 labels and background music. Your lesson needs three parts. What is best? A. Keep everything. B. Keep the music but hide the labels. C. Show only the three labels and turn the music off. D. Read all 40 labels aloud.',
            '6. When should students make a prediction? A. Before they see the model. B. While the model is turning. C. After you explain the answer. D. At home after class.',
            '7. You want pairs to talk about the model. Which instruction is strongest? A. Talk to your partner. B. Agree on one sentence that explains it. C. Listen while your partner talks. D. Compare your handwriting.',
            '8. You ask a good question and the class is silent. What do you do first? A. Answer it yourself. B. Ask an easier question at once. C. Call the best student. D. Wait at least three seconds.',
            '9. The internet fails just before your 3D moment. What is the best plan? A. Cancel the topic. B. Use the saved lesson or screenshots and keep the five steps. C. Give free time until it returns. D. Describe the model from memory without a question.',
            '10. Which is the best sign that students learned? A. They clapped. B. They asked to see it again. C. They explained a new case without the model. D. They said that it was fun.',
          ),
          table(
            ['No.', 'Answer', 'Why'],
            [
              ['1', 'B', 'Position in space matters here, and a flat drawing hides it.'],
              ['2', 'C', '3D can help, but the result depends on the subject.'],
              ['3', 'A', 'Teacher-led videos raised scores. Tablets that left the teacher out lowered them.'],
              ['4', 'D', 'Real blood is never blue. Models use codes, and students should know that.'],
              ['5', 'C', 'Interesting extras that are off the point can lower learning.'],
              ['6', 'A', 'A guess before looking gives students a reason to look closely.'],
              ['7', 'B', 'Pair talk works better when students are asked to agree.'],
              ['8', 'D', 'With more waiting time, answers are longer and more students join in.'],
              ['9', 'B', 'The thinking steps matter more than the live model.'],
              ['10', 'C', 'Enjoyment is good, but explaining a new case shows understanding.'],
            ],
          ),
        ],
      },
      {
        heading: 'Spare questions',
        blocks: [
          p('Use these if you take the quiz again. The draft course mixes the order on a retake.'),
          list(
            '11. A real leaf is on your table. The lesson is about its shape. What should you use first? A. The real leaf. B. A 3D leaf. C. A video of a leaf. D. A headset.',
            '12. A solar system model shows the planets very close together. When is it fine to use it? A. When teaching distances. B. When teaching the order of the planets, with a warning about distance. C. Never. D. Always, with no comment.',
            '13. How many stopping places does this course suggest for a four-minute explore step? A. None. B. Two. C. Six. D. As many as possible.',
            '14. Why should you judge the third 3D lesson and not only the first? A. The first is always bad. B. Students need three lessons to see 3D. C. The software improves. D. Early excitement may come from novelty.',
            '15. Students loved the lesson, but half of the exit sentences are wrong. What next? A. Move on, because they enjoyed it. B. Stop using 3D. C. Teach the idea again in another way, then check again. D. Give a punishment test.',
          ),
          table(
            ['No.', 'Answer', 'Why'],
            [
              ['11', 'A', 'If the real object is there and shows the idea, use it.'],
              ['12', 'B', 'A model can be useful for one idea and wrong for another.'],
              ['13', 'B', 'Two stops keep attention on the main idea.'],
              ['14', 'D', 'Interest can be high just because something is new.'],
              ['15', 'C', 'Use what the sentences tell you to decide the next step.'],
            ],
          ),
        ],
      },
      {
        heading: 'Check this',
        blocks: [
          list(
            'You can say when 3D helps and when a picture is enough.',
            'You have one 10-minute plan with two stopping places.',
            'You counted 7 or more on the quiz, or you used the spare questions.',
          ),
        ],
      },
      {
        heading: 'After this course',
        blocks: [
          p('Next, read Course 1.2 and plan three thinking questions.'),
        ],
      },
      {
        heading: 'Sources and limits',
        blocks: [
          p(
            'Every research claim in this course comes from the draft source list: Teplá et al., 2022; Beg et al., 2022; Höffler, 2010; Kühl et al., 2022; Cromley et al., 2023; Sundararajan and Adesope, 2020; Xie et al., 2017; Tenenbaum et al., 2019; Price and Clement, 2013; Rowe, 1987; Yang et al., 2021; Guo et al., 2014.',
          ),
          p(
            'The draft notes that some papers were read only in part. Before launch, the full text of Höffler, Cromley and Sundararajan still needs a full read, and a science teacher should check the heart example.',
          ),
        ],
      },
    ],
  },
  {
    slug: 'course-1-2',
    title: 'Course 1.2 Questions that get students talking',
    summary:
      'Use a 3D model to start real student talk, and keep that talk going so the whole class thinks.',
    group: 'Teacher courses',
    audience: 'Any school teacher. Take course 1.1 first if 3D is new to you.',
    related: ['course-1-1', 'course-1-3', 'present-a-lesson', 'languages'],
    practicePath: '/workspace/model-lab',
    practiceLabel: 'Open a model and plan three questions',
    sections: [
      {
        heading: 'What this course is',
        blocks: [
          p(
            'This is a two-hour Level 1 Explorer course. By the end, you can use a 3D model to start real student talk, and you can keep that talk going so that the whole class thinks.',
          ),
          p(
            'The running example is why the Moon seems to change shape. A 3D model of the Sun, Earth and Moon suits this topic, because everything depends on where you stand. Scene Builder can hold Earth and Moon if you want to try that view.',
          ),
          table(
            ['Unit', 'You will be able to', 'Time'],
            [
              ['1. Ask questions that need thinking', 'Turn a recall question into a thinking question', '20 min'],
              ['2. Give time to think', 'Wait three seconds, twice', '20 min'],
              ['3. Pair talk that agrees', 'Run pair talk with one shared answer', '20 min'],
              ['4. Keep the talk going', 'Reply without closing the talk', '20 min'],
              ['5. Bring in every student', 'Hear from more than the same five', '20 min'],
              ['Practice and quiz', 'Plan three questions and check your answers', '20 min'],
            ],
          ),
          note(
            'These course drafts describe a quiz pass of 7 out of 10 and certificate wording. This Academy site does not mark a quiz or issue a certificate yet.',
          ),
        ],
      },
      {
        heading: 'How to take this course',
        blocks: [
          steps(
            'Take Course 1.1 first if 3D is new to you.',
            'Read one unit and answer its check question.',
            'Write the Moon questions in your own subject.',
            'Plan three questions in LessonCloud, then take the quiz.',
          ),
        ],
      },
      {
        heading: 'Unit 1. Ask questions that need thinking',
        blocks: [
          p(
            'A 3D model does not make students think. Your question does. The same model can lead to one-word answers or to a real discussion.',
          ),
          p(
            'In a UK trial in 76 schools, teachers learned to lead richer classroom talk. Their pupils made about two extra months of progress in English and science, and one in maths. Those teachers had training and regular mentoring for two terms, so a short course like this is only a first step (EEF, Dialogic Teaching).',
          ),
          table(
            ['Step', 'What students do', 'Moon example'],
            [
              ['1. Notice', 'Describe what they see', 'Which part of the Moon is bright?'],
              ['2. Predict', 'Say what will happen next', 'If the Moon moves here, what will we see from Earth?'],
              ['3. Explain', 'Give a reason', 'Why do we sometimes see only a thin bright edge?'],
              ['4. Challenge', 'Test the idea or the model', 'Some people say that Earth’s shadow causes this. How could you show that they are wrong?'],
            ],
          ),
          p(
            'Start low so that everyone can join. Then climb. Plan one question for each step, and write them down before class.',
          ),
          table(
            ['Flat question', 'Thinking question'],
            [
              ['What is this phase called?', 'What must be true about the Sun and Moon for us to see this?'],
              ['How many sides does a cube have?', 'Which sides can you not see? How do you know they are there?'],
              ['What is this monument called?', 'What does this doorway tell you about who was welcome here?'],
            ],
          ),
          note(
            'Check: which is higher on the ladder, “What colour is this part?” or “What would change if this part were missing?” The second. Students must use the idea and not only look.',
          ),
        ],
      },
      {
        heading: 'Unit 2. Give time to think',
        blocks: [
          p(
            'Most teachers wait one second or less after a question. That is too short for a student to look at a model, think, and find words.',
          ),
          list(
            'First wait: after your question, before anyone answers.',
            'Second wait: after a student stops talking, before you reply. Many students add their best idea here.',
          ),
          p(
            'Rowe found that when both waits reached three seconds or more, students gave longer answers, used more evidence, and asked more questions of their own. More students joined in too (Rowe, 1987).',
          ),
          p('Three habits that break the silence:'),
          list(
            'Repeating the answer. If you repeat every answer, students stop listening to each other, and the second wait is lost.',
            '“Yes, but...” Students hear that the idea is wrong, and they stop thinking.',
            'Moving the model too soon. The movement gives the answer away. Keep the model still while students think.',
          ),
          p(
            'Rowe also warned that reading about waiting changes little. Teachers often slip back to a fast pace after three or four weeks. Tell the class you will wait. Count on your fingers. Record five minutes of one lesson for your own use only, count your waits, and do it again after a month.',
          ),
          note(
            'Check: a student says, “The Moon is... behind the...” and stops. Wait again, for at least three seconds. The student is probably still thinking.',
          ),
        ],
      },
      {
        heading: 'Unit 3. Pair talk that agrees',
        blocks: [
          p(
            'In a class of 50, whole-class talk gives a voice to only a few students. Pair talk gives a voice to all of them, in two minutes.',
          ),
          p(
            'A review of 71 groups of learners aged 4 to 18 found that students learn more by talking together than by working alone. When students were told to reach agreement, the gain was much larger than when they were only told to talk (Tenenbaum et al., 2019).',
          ),
          table(
            ['Step', 'Time', 'What you say'],
            [
              ['1. Think', '30 sec', 'Look at the model. Think alone. No talking yet.'],
              ['2. Tell', '30 sec', 'Tell your partner your idea and one reason.'],
              ['3. Agree', '1 min', 'Now agree on one sentence. Both of you must be ready to say it.'],
              ['4. Share', '1 min', 'Pair three, what did you agree? Who agreed on something different?'],
            ],
          ),
          p('The timings are a suggestion. Change them to suit your class.'),
          p(
            'When pairs do not agree, that is useful. Ask, “What could we look at on the model to decide?” Turn the model to that place, and let the pair look again.',
          ),
          p(
            'Students can think together in their home language and share in the language of the lesson. In a study of government primary schools in Delhi and Assam, teachers saw more engagement when home languages were used in a planned way, and the researchers saw no harm to learning (Tsimpli et al., 2026). That study did not use 3D models. LessonCloud can also write a lesson in a supported class language. Review that draft before you teach it.',
          ),
          note(
            'Check: pairs talk for two minutes, but nobody can say what they decided. The missing task was to agree on one sentence.',
          ),
        ],
      },
      {
        heading: 'Unit 4. Keep the talk going',
        blocks: [
          p(
            'What you say after an answer decides whether the talk grows or stops. “Correct, very good” often ends it.',
          ),
          table(
            ['Reply', 'Say this', 'Use it when'],
            [
              ['Ask for a reason', 'What makes you think so?', 'The answer is right or wrong'],
              ['Point to proof', 'Where can you see that on the model?', 'Students are guessing'],
              ['Invite another', 'Who can add to that, or disagree?', 'One student is leading'],
              ['Test it', 'Would that still work if the Moon were here?', 'The idea seems too simple'],
              ['Join ideas', 'How is Asha’s idea different from Ravi’s?', 'Two ideas are on the table'],
            ],
          ),
          p(
            'A common wrong idea is that Earth’s shadow causes the phases of the Moon. Do not correct it at once. Say, “Let us test that.” Then use the model:',
          ),
          steps(
            'Show that the Sun lights half of the Moon at all times.',
            'Move to the view from Earth. Ask how much of the bright half the class can see now.',
            'Move the Moon a quarter of the way round. Ask again.',
            'Ask where Earth’s shadow is, and whether it is touching the Moon. It usually is not. When it does, we see a lunar eclipse.',
          ),
          p(
            'Now students can correct the idea themselves. Finish by saying the right idea clearly, so that nobody leaves with the wrong one.',
          ),
          p(
            'In a small study in one US school, some teachers used a moving image as a tool for asking, and others used it as a tool for telling (Price and Clement, 2013). Before you touch the model, ask: “Am I about to give the answer away?”',
          ),
          note(
            'Check: a student gives the right answer. Why ask “What makes you think so?” The student may have guessed, and the reason helps the rest of the class.',
          ),
        ],
      },
      {
        heading: 'Unit 5. Bring in every student',
        blocks: [
          p(
            'In many classes, the same few hands go up. The others learn that they do not need to think. Small routines can change that. These routines need no student devices.',
          ),
          table(
            ['Routine', 'How it works', 'Moon example'],
            [
              ['Finger vote', 'Show 1, 2 or 3 fingers for an answer, all together', 'Which picture will we see: 1, 2 or 3?'],
              ['Stand on a side', 'Move to the wall that matches your view', 'Shadow or sunlight?'],
              ['Numbered pairs', 'Call a pair number, not a raised hand', 'Pair nine, your sentence please'],
              ['Student guide', 'One student moves the model, others direct', 'Move it until we see a half Moon'],
            ],
          ),
          p(
            'Always give pair talk before you call a number. Then nobody is caught without an idea, and a shy student can say “we think”.',
          ),
          p(
            'Vote twice: before the talk and again after it. If many students change their minds, ask one of them, “What changed your mind?”',
          ),
          p(
            'Draw your seating plan. Put a dot for each student who speaks to the class. After one week, look at the empty places. Start there next week.',
          ),
          note(
            'These routines are common classroom practice. The draft course did not find studies that test them with 3D models. After a finger vote, if half the class is wrong, do not give the answer yet. Ask pairs to talk and agree, show the model again, and then vote a second time.',
          ),
        ],
      },
      {
        heading: 'Practice in LessonCloud',
        blocks: [
          steps(
            'Choose a 3D model in LessonCloud for a topic you will teach soon.',
            'Write three questions: one Predict, one Explain, and one Challenge.',
            'For each question, write the wrong answer that you expect.',
            'Choose the place on the model that will help students test that wrong answer.',
            'Say your questions aloud, and practise waiting three seconds after each.',
          ),
        ],
      },
      {
        heading: 'Quiz',
        blocks: [
          list(
            '1. Which question asks for the most thinking? A. What is this part called? B. What colour is this part? C. How many parts can you count? D. What would change if this part were missing?',
            '2. What is the second wait? A. The pause after a student stops talking. B. The pause before the bell. C. A repeat of the first question. D. The time to load the model.',
            '3. How long should you wait, as a minimum? A. Half a second. B. One second. C. Three seconds. D. One minute.',
            '4. Why should you avoid repeating every student answer? A. It is impolite. B. It cuts the thinking time and students stop listening to each other. C. It makes the lesson too short. D. It makes the answer wrong.',
            '5. Which instruction gives pair talk the strongest purpose? A. Discuss. B. Talk quietly. C. Agree on one sentence and be ready to say it. D. Take turns to read.',
            '6. A pair disagrees about the Moon. What is the best next step? A. Tell them who is right. B. Ask what they could look at on the model to decide. C. Ask them to stop talking. D. Give them a new topic.',
            '7. A student says that Earth’s shadow causes the phases. What is the best first reply? A. Let us test that with the model. B. No, that is wrong. C. Yes, but that is only a small part. D. Who knows the right answer?',
            '8. Why do we see phases of the Moon? A. Clouds cover part of the Moon. B. Earth’s shadow falls on the Moon every night. C. The Moon makes less light on some days. D. We see different amounts of the half that is lit by the Sun.',
            '9. After a finger vote, half of the class is wrong. What should you do? A. Give the answer at once. B. Pairs talk and agree, then the class votes again. C. Ask only the best student. D. Move to the next topic.',
            '10. Why call “Pair nine” after pair talk, and not ask for raised hands? A. It is faster to mark. B. It surprises students who are not ready. C. It lets more students speak, and they have had time to prepare. D. It keeps the class silent.',
          ),
          table(
            ['No.', 'Answer', 'Why'],
            [
              ['1', 'D', 'Students must use the idea, not only name or count.'],
              ['2', 'A', 'Students often add their best thinking after a short pause.'],
              ['3', 'C', 'The student gains appeared at about three seconds or more.'],
              ['4', 'B', 'Repeating removes the second wait and makes you the only voice that matters.'],
              ['5', 'C', 'Reviews show larger gains when students are asked to agree.'],
              ['6', 'B', 'The model becomes evidence, and students do the thinking.'],
              ['7', 'A', 'Testing lets students see for themselves why the idea fails.'],
              ['8', 'D', 'The Sun always lights half of the Moon. Our view of that half changes.'],
              ['9', 'B', 'A second vote after talk gives everyone a chance to rethink.'],
              ['10', 'C', 'Talk time first, then a call, brings in quiet students fairly.'],
            ],
          ),
        ],
      },
      {
        heading: 'Spare questions',
        blocks: [
          list(
            '11. Why start with a Notice question? A. Everyone can answer it, so everyone joins. B. It is the hardest. C. It ends the lesson quickly. D. It needs no model.',
            '12. What often happens a few weeks after teachers start waiting longer? A. Students complain. B. Nothing changes at all. C. Waiting becomes automatic for everyone. D. Teachers slip back to a fast pace.',
            '13. When can students use their home language in pair talk? A. Never. B. When it helps them think, before sharing in the lesson language. C. Only in exams. D. Only if the teacher speaks it.',
            '14. What is the danger of turning the model while students are still thinking? A. The screen may break. B. The class becomes too quiet. C. The movement can give the answer away. D. Students cannot see colours.',
            '15. A student gives the right answer. Which reply helps the class most? A. Correct. Next. B. What makes you think so? C. I knew you would know. D. Say it louder.',
          ),
          table(
            ['No.', 'Answer', 'Why'],
            [
              ['11', 'A', 'An easy first step brings the whole class in.'],
              ['12', 'D', 'Checking a short recording helps you keep the habit.'],
              ['13', 'B', 'A study in Delhi and Assam reported more engagement and no harm to learning.'],
              ['14', 'C', 'Keep the model still until someone has answered.'],
              ['15', 'B', 'The reason helps others learn and shows whether it was a guess.'],
            ],
          ),
        ],
      },
      {
        heading: 'Check this',
        blocks: [
          list(
            'You have one Predict question, one Explain question, and one Challenge question.',
            'You can wait three seconds twice without answering yourself.',
            'You counted 7 or more on the quiz, or you used the spare questions.',
          ),
        ],
      },
      {
        heading: 'After this course',
        blocks: [
          p('Next, read Course 1.3 and clean up one lesson.'),
        ],
      },
      {
        heading: 'Sources and limits',
        blocks: [
          p(
            'Research claims in this course come from EEF Dialogic Teaching; Rowe, 1987; Tenenbaum et al., 2019; Price and Clement, 2013; Tsimpli et al., 2026; and Guo et al., 2014.',
          ),
          p(
            'The question ladder, the pair-talk timings, the five replies, and the four routines are not backed by a study in that list. They come from common classroom practice. The draft also asks for a full read of the EEF evaluation report, and for a science teacher to check the Moon example.',
          ),
        ],
      },
    ],
  },
  {
    slug: 'course-1-3',
    title: 'Course 1.3 Hold attention without distraction',
    summary:
      'Win attention at the start of a 3D lesson, guide it to the right place, and remove whatever pulls it away.',
    group: 'Teacher courses',
    audience: 'Any school teacher. Take course 1.1 first if 3D is new to you.',
    related: ['course-1-1', 'course-1-2', 'labels-and-studio', 'edit-a-draft'],
    practicePath: '/workspace/lessons',
    practiceLabel: 'Open a lesson and clean it up',
    sections: [
      {
        heading: 'What this course is',
        blocks: [
          p(
            'This is a two-hour Level 1 Explorer course. By the end, you can win attention at the start of a 3D lesson, guide it to the right place, and remove whatever pulls it away.',
          ),
          p(
            'The running example is why some volcanoes explode and others flow gently. It is an exciting topic, so it is easy to add too much.',
          ),
          table(
            ['Unit', 'You will be able to', 'Time'],
            [
              ['1. What attention needs', 'Tell interest and learning apart', '20 min'],
              ['2. Hooks that serve the lesson', 'Open with a question that matters', '20 min'],
              ['3. Guide the eyes', 'Use cues to show where to look', '20 min'],
              ['4. Short steps', 'Break a model into clear stages', '20 min'],
              ['5. What to leave out', 'Cut what does not help', '20 min'],
              ['Practice and quiz', 'Clean up one lesson and check your answers', '20 min'],
            ],
          ),
          note(
            'These course drafts describe a quiz pass of 7 out of 10 and certificate wording. This Academy site does not mark a quiz or issue a certificate yet.',
          ),
        ],
      },
      {
        heading: 'How to take this course',
        blocks: [
          steps(
            'Take Course 1.1 first if 3D is new to you.',
            'Read one unit and answer its check question.',
            'Use a lesson you already made in LessonCloud for the practice.',
            'Take the quiz after you have removed at least two extras.',
          ),
        ],
      },
      {
        heading: 'Unit 1. What attention needs',
        blocks: [
          p(
            'You may have heard that students can pay attention for only eight seconds, or for only ten minutes. Do not plan your lessons around these numbers.',
          ),
          list(
            'There is no fixed limit. A review of the evidence on lectures found no good support for a 10 to 15 minute attention limit. Attention changed more from teacher to teacher than from one teaching format to another (Bradbury, 2016).',
            'You matter. Attention is not a clock that runs out. It rises and falls with what you ask students to do.',
            'Attention is not learning. Students can watch a lava explosion with wide eyes and remember only the lava.',
          ),
          p(
            'Most of this evidence comes from college lectures. School children may differ, so watch your own class.',
          ),
          table(
            ['', 'Excited by the show', 'Interested in the idea'],
            [
              ['Students say', 'Wow! Play it again!', 'Why did that one explode?'],
              ['It lasts', 'As long as the effect', 'Until the question is answered'],
              ['You need it', 'For a moment, at the start', 'For the whole lesson'],
            ],
          ),
          p('A good lesson moves students from the first kind of interest to the second.'),
          note(
            'Check: your class is silent and staring at the model. Are they learning? You cannot tell yet. Ask a question about the idea and listen to the answers.',
          ),
        ],
      },
      {
        heading: 'Unit 2. Hooks that serve the lesson',
        blocks: [
          p(
            'Social media videos win attention in the first seconds. You can borrow that idea, but your hook must do a job: it must open the main question of the lesson.',
          ),
          p(
            'When students try to answer a question before they learn, they remember that answer better later, even if their first guess is wrong (Pan and Carpenter, 2023). The gain is mostly for the question you asked. So ask about the idea that matters most. In LessonCloud, the Mystery presentation flow is built for a prediction before the explanation.',
          ),
          table(
            ['Hook', 'How it works', 'Volcano example'],
            [
              ['Mystery', 'Show a result and hide the cause', 'Two volcanoes. One exploded and one flowed. What was different inside?'],
              ['Guess first', 'Ask for a guess, then find out', 'Which is more dangerous: runny lava or thick, sticky lava?'],
              ['Surprise', 'Show something that seems wrong', 'This volcano threw out rock that can float on water. How?'],
              ['Zoom in', 'Start very close, then pull back', 'Show tiny bubbles in rock: What made these holes?'],
            ],
          ),
          p('Test your hook with two questions:'),
          steps(
            'Can I answer the hook with today’s main idea? If not, it is decoration.',
            'Will I come back to it at the end? If not, students are left waiting.',
          ),
          p('Keep the hook under one minute. Then start the lesson.'),
          note(
            'The draft course has not found good studies of social-media style hooks inside a real classroom with 3D. A funny cat clip is a bad hook for a volcano lesson, because the main idea does not explain the cat.',
          ),
        ],
      },
      {
        heading: 'Unit 3. Guide the eyes',
        blocks: [
          p(
            'When a 3D model appears, students look everywhere. Bright colours and moving parts win, even if they do not matter. Your job is to show where to look. In LessonCloud, labels and hotspots are the cues you control.',
          ),
          p(
            'Cues such as arrows, colours and labels gave small to medium gains, both in remembering and in using ideas in new cases (Xie et al., 2017).',
          ),
          table(
            ['Cue', 'How to use it', 'Volcano example'],
            [
              ['Hotspot', 'One label at a time, opened when needed', 'Open “magma chamber” first'],
              ['Colour', 'Bright for the key part, grey for the rest', 'Only the gas bubbles are bright'],
              ['Zoom', 'Move close to the key part, then return', 'Go down the pipe, then come back out'],
              ['Your hand', 'Point and hold for two seconds', 'Trace the path of the magma'],
              ['Your voice', 'Name the place before you explain', 'Look at the top of the pipe. Ready?'],
            ],
          ),
          p(
            'Do not explain one part while another part is moving. Say where to look, pause, and then explain. If two parts matter, show them one after the other, and then together.',
          ),
          p(
            'Do not depend on colour alone. Some students cannot tell red from green. Add a label, an arrow, or a shape as well as colour, and make labels large enough for the last bench.',
          ),
          note(
            'Check: your model has 12 hotspots and all are open. Close them all. Open only the one that you are talking about.',
          ),
        ],
      },
      {
        heading: 'Unit 4. Short steps',
        blocks: [
          p(
            'A long animation runs at its own speed. Students who miss one part are lost for the rest. Short steps give everyone time to catch up.',
          ),
          p(
            'A review of 56 studies found that learning in short segments with breaks helped students to remember and use ideas, and it lowered mental load. It also took more time, so choose your stops with care (Rey et al., 2019).',
          ),
          table(
            ['Stage', 'What the model shows', 'What students do'],
            [
              ['1. Deep', 'Hot magma collects under the ground', 'Point to where it can escape'],
              ['2. Rising', 'Magma moves up, and gas bubbles grow', 'Predict: what will the bubbles do?'],
              ['3. Runny magma', 'Gas escapes easily, and lava flows', 'Tell a partner why it is calm'],
              ['4. Sticky magma', 'Gas is trapped, pressure builds, and it explodes', 'Agree on one sentence: why did it explode?'],
            ],
          ),
          p(
            'A shaken soda bottle can help, if you say where the comparison stops. Magma is hot melted rock, not water.',
          ),
          list(
            'Stop when something changes, not after a fixed number of minutes.',
            'Give every stop a small job: point, guess, write, or tell.',
            'Use three or four stops. More will break the story.',
            'At the end, play it all once without stopping, so that students see the whole.',
          ),
          note(
            'Check: a two-minute animation has no pause button. Play it once with no sound, ask what students noticed, and then talk through screenshots of the key stages.',
          ),
        ],
      },
      {
        heading: 'Unit 5. What to leave out',
        blocks: [
          p('This is the hardest skill, because the extras are often the parts that we enjoy most.'),
          list(
            'Interesting but off-topic details lower learning. A review of 58 studies with more than 7,500 students found this. It was worse when the detail sat next to an important picture, or stayed on the screen (Sundararajan and Adesope, 2020).',
            'Short social-media videos are weak teachers. In one online experiment with about 120 young adults, those who read a text did better in a quiz than those who watched short videos with the same content (TU Braunschweig). The researchers did not say that short videos have no place in class. They said that they cannot replace deeper learning.',
          ),
          table(
            ['Extra', 'Decision', 'Why'],
            [
              ['Rumbling sound during the explosion', 'Keep, briefly', 'It belongs to the event. Turn it off while you explain'],
              ['Story of a famous eruption', 'Move', 'Good at the end, when students can explain it'],
              ['Background music', 'Cut', 'It competes with your voice'],
              ['Model that spins all the time', 'Cut', 'Students cannot study a moving target'],
              ['Funny character on every slide', 'Cut', 'It stays on screen and pulls the eyes away'],
            ],
          ),
          p(
            'Borrow from social media the fast start, the clear question, and the short steps. Leave behind the constant change, the noise, and the next video that plays by itself. Fun is welcome, as long as it is about the idea.',
          ),
          note(
            'Check: a fascinating fact about a scientist’s pet dog does not belong in the volcano lesson. Leave it out, or tell it after class.',
          ),
        ],
      },
      {
        heading: 'Practice in LessonCloud',
        blocks: [
          steps(
            'Open a lesson you have already made.',
            'Write its main idea in one sentence.',
            'Check the hook with the two-question hook test. Change it if it fails.',
            'Choose three or four stops, and give each one a small job.',
            'Remove at least two things that do not help the main idea.',
            'Show the lesson to a friend for one minute. Ask, “Where did you look first?”',
          ),
        ],
      },
      {
        heading: 'Quiz',
        blocks: [
          list(
            '1. What does the evidence say about a 10 to 15 minute attention limit? A. It is proven for all ages. B. The support for it is weak, and the teacher makes a bigger difference. C. It is now eight seconds. D. It is true only for science.',
            '2. Students shout “Wow!” at the explosion. What do you know? A. They understand volcanoes. B. They will remember the cause. C. They are excited, but you must still check learning. D. The lesson is complete.',
            '3. Which is the best hook for a lesson on why volcanoes explode? A. One flowed and one exploded. What was different inside? B. A funny animal clip. C. A loud song about nature. D. The title of the chapter.',
            '4. Students guess wrongly before the lesson. Is the guess a waste of time? A. Yes, wrong guesses always stay. B. Yes, only right guesses help. C. It helps only the top students. D. No, trying first can help them remember the right answer later.',
            '5. Your model has 12 open hotspots. What should you do? A. Read them all in order. B. Make them bigger. C. Close them and open one at a time. D. Add arrows to all of them.',
            '6. Why should you not depend on colour alone? A. Colour is distracting. B. Some students cannot tell certain colours apart. C. Projectors show no colour. D. Labels are always better than colour.',
            '7. Where is the best place to pause a model? A. When something important changes. B. Every 30 seconds. C. Only at the end. D. Whenever students make a noise.',
            '8. What is the cost of teaching in short steps? A. Students remember less. B. It works only with headsets. C. It needs special software. D. It takes more time.',
            '9. You have a great story about a famous eruption. Where does it fit best? A. Playing during the explanation. B. On screen during the whole lesson. C. At the end, when students can explain it. D. In place of the main idea.',
            '10. What should you borrow from social-media videos? A. The constant change of pictures. B. A fast start with a clear question. C. Autoplay of the next video. D. Background music.',
          ),
          table(
            ['No.', 'Answer', 'Why'],
            [
              ['1', 'B', 'A review found little good evidence for a fixed limit.'],
              ['2', 'C', 'Excitement and understanding are different things.'],
              ['3', 'A', 'The main idea of the lesson answers this hook.'],
              ['4', 'D', 'Studies show a benefit even when the first guess is wrong.'],
              ['5', 'C', 'One cue at a time shows students where to look.'],
              ['6', 'B', 'Add a label, an arrow or a shape as well.'],
              ['7', 'A', 'Stops work best at the natural steps of the idea.'],
              ['8', 'D', 'Steps help, but they take time, so choose three or four.'],
              ['9', 'C', 'Then the story uses the idea and does not compete with it.'],
              ['10', 'B', 'The clear start helps. The constant change does not.'],
            ],
          ),
        ],
      },
      {
        heading: 'Spare questions',
        blocks: [
          list(
            '11. Why do some volcanoes explode? A. They are taller. B. Gas is trapped in sticky magma until the pressure is released. C. Their lava is runny. D. They contain no gas.',
            '12. Which extra is worst during an explanation? A. A pause. B. A pointing hand. C. A zoom to the key part. D. A cartoon that stays on the screen.',
            '13. What is the second question of the hook test? A. Will I come back to it at the end? B. Is it funny? C. Is it longer than five minutes? D. Does it have music?',
            '14. What should each stop have? A. A new joke. B. A new colour. C. A small job for students. D. A longer label.',
            '15. After teaching the stages, why play the whole animation once more? A. To fill time. B. So that students see how the stages join. C. To make them quiet. D. To test the speakers.',
          ),
          table(
            ['No.', 'Answer', 'Why'],
            [
              ['11', 'B', 'Runny magma lets gas escape. Sticky magma traps it.'],
              ['12', 'D', 'Off-topic extras that stay on screen are among the most harmful.'],
              ['13', 'A', 'Students want the answer to the question that you opened.'],
              ['14', 'C', 'Point, guess, write or tell. The job keeps students thinking.'],
              ['15', 'B', 'Steps help students understand the parts. The full run joins them.'],
            ],
          ),
        ],
      },
      {
        heading: 'Check this',
        blocks: [
          list(
            'You can tell interest in the show from interest in the idea.',
            'You have removed at least two extras from one real lesson.',
            'You counted 7 or more on the quiz, or you used the spare questions.',
          ),
        ],
      },
      {
        heading: 'After this course',
        blocks: [
          p(
            'If you have finished 1.1, 1.2, and 1.3, go back to the Level 1 guide and make the practice lesson.',
          ),
        ],
      },
      {
        heading: 'Sources and limits',
        blocks: [
          p(
            'Research claims in this course come from Bradbury, 2016; Pan and Carpenter, 2023; Xie et al., 2017; Rey et al., 2019; Sundararajan and Adesope, 2020; TU Braunschweig; and Guo et al., 2014.',
          ),
          p(
            'The hook test, the four hooks as a set, and the advice to use three or four stops are not backed by a study in that list. The draft asks for the full text of Rey, Sundararajan, Bradbury and the Braunschweig papers, and for a geography teacher to check the volcano example.',
          ),
        ],
      },
    ],
  },
];
