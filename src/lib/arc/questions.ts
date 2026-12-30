/**
 * The ARC survey instrument (build spec section 7).
 *
 * ┌──────────────────────────────────────────────────────────────────────┐
 * │  DRAFT. These questions were written from the three topics the spec  │
 * │  names -- classroom AI use, academic integrity, confidence -- as a   │
 * │  stand-in until the real instrument arrives. Replace the wording,    │
 * │  add or remove questions, keep the shapes. Nothing else in the       │
 * │  survey code knows what the questions are. The Korean is a draft     │
 * │  translation of a draft; both need the research team's eye.          │
 * └──────────────────────────────────────────────────────────────────────┘
 *
 * Two constraints from the spec are built into the shapes rather than left
 * to discipline: there is no question type for a name or a school, and a
 * response is stored as answers keyed by these ids and nothing else.
 *
 * Ids and option values are permanent once responses exist -- they are the
 * CSV column names and cell values, the same whichever language the teacher
 * answered in. Only the labels are translated.
 */

import type { Locale } from '../i18n/locale.ts';

export interface Localized {
  en: string;
  ko: string;
}

export function text(value: Localized, locale: Locale): string {
  return value[locale];
}

export interface Option {
  /** Stored and exported; never shown. */
  value: string;
  label: Localized;
}

export type Question =
  | { id: string; kind: 'choice'; text: Localized; help?: Localized; options: Option[]; required?: boolean }
  | { id: string; kind: 'multi'; text: Localized; help?: Localized; options: Option[]; required?: boolean }
  | {
      id: string;
      kind: 'scale';
      text: Localized;
      help?: Localized;
      /** What 1 and 5 mean, read out with the ends of the scale. */
      low: Localized;
      high: Localized;
      required?: boolean;
    }
  | { id: string; kind: 'text'; text: Localized; help?: Localized; required?: boolean; maxLength?: number };

export interface Section {
  title: Localized;
  intro?: Localized;
  questions: Question[];
}

export interface Survey {
  title: Localized;
  intro: Localized;
  sections: Section[];
}

export const SCALE_POINTS = [1, 2, 3, 4, 5] as const;

const o = (value: string, en: string, ko: string): Option => ({ value, label: { en, ko } });
const t = (en: string, ko: string): Localized => ({ en, ko });

export const SURVEY: Survey = {
  title: t('Teachers and AI in the classroom', '교사와 교실 속 AI'),
  intro: t(
    'This survey asks how you and your students are using AI tools, what that has meant for academic integrity, and how confident you feel about it. It takes about ten minutes. It does not ask for your name or your school, and answers are stored only as the answers themselves.',
    '이 설문은 선생님과 학생들이 AI 도구를 어떻게 쓰고 있는지, 그것이 학업 윤리에 어떤 영향을 주었는지, 그리고 얼마나 자신 있는지를 묻습니다. 약 10분이 걸립니다. 이름이나 학교는 묻지 않으며, 답변은 답변 그 자체로만 저장됩니다.',
  ),
  sections: [
    {
      title: t('About your teaching', '선생님의 수업에 관하여'),
      intro: t(
        'So that responses can be compared across settings. Nothing here identifies you.',
        '환경에 따라 응답을 비교하기 위한 것입니다. 신원을 알 수 있는 내용은 없습니다.',
      ),
      questions: [
        {
          id: 'level',
          kind: 'choice',
          text: t('Which level do you mainly teach?', '주로 어느 학교급을 가르치시나요?'),
          options: [
            o('primary', 'Primary', '초등학교'),
            o('middle', 'Middle school', '중학교'),
            o('high', 'High school', '고등학교'),
            o('university', 'University', '대학교'),
            o('other', 'Other', '기타'),
          ],
          required: true,
        },
        {
          id: 'subject',
          kind: 'choice',
          text: t('Which area do you mainly teach?', '주로 어느 분야를 가르치시나요?'),
          options: [
            o('languages', 'Languages and literature', '언어와 문학'),
            o('mathematics', 'Mathematics', '수학'),
            o('sciences', 'Sciences', '과학'),
            o('social', 'Social studies and humanities', '사회와 인문'),
            o('arts', 'Arts', '예술'),
            o('technology', 'Technology and computing', '기술과 컴퓨팅'),
            o('other', 'Other', '기타'),
          ],
          required: true,
        },
        {
          id: 'years',
          kind: 'choice',
          text: t('How long have you been teaching?', '교직 경력은 얼마나 되시나요?'),
          options: [
            o('under3', 'Less than 3 years', '3년 미만'),
            o('3to10', '3 to 10 years', '3년에서 10년'),
            o('11to20', '11 to 20 years', '11년에서 20년'),
            o('over20', 'More than 20 years', '20년 초과'),
          ],
          required: true,
        },
      ],
    },
    {
      title: t('AI in your classroom', '교실 속 AI'),
      questions: [
        {
          id: 'own_use',
          kind: 'choice',
          text: t('How often do you use AI tools in your own teaching work?', '수업 준비나 업무에 AI 도구를 얼마나 자주 쓰시나요?'),
          help: t('Planning, marking, making materials, or anything else.', '수업 계획, 채점, 자료 제작, 그 밖의 모든 일을 포함합니다.'),
          options: [
            o('never', 'Never', '전혀 안 씀'),
            o('yearly', 'A few times a year', '일 년에 몇 번'),
            o('monthly', 'Monthly', '한 달에 한 번쯤'),
            o('weekly', 'Weekly', '일주일에 한 번쯤'),
            o('daily', 'Most days', '거의 매일'),
          ],
          required: true,
        },
        {
          id: 'own_purposes',
          kind: 'multi',
          text: t('What do you use AI tools for? Choose all that apply.', 'AI 도구를 어떤 용도로 쓰시나요? 해당하는 것을 모두 고르세요.'),
          options: [
            o('planning', 'Planning lessons', '수업 계획'),
            o('materials', 'Making worksheets or examples', '학습지나 예시 만들기'),
            o('marking', 'Marking or feedback', '채점이나 피드백'),
            o('explaining', 'Explaining a topic to myself', '스스로 내용 이해하기'),
            o('translation', 'Translation', '번역'),
            o('admin', 'Administrative writing', '행정 문서 작성'),
            o('none', 'I do not use them', '쓰지 않음'),
          ],
        },
        {
          id: 'student_use',
          kind: 'choice',
          text: t('How often do you see your students using AI tools for schoolwork?', '학생들이 과제에 AI 도구를 쓰는 것을 얼마나 자주 보시나요?'),
          options: [
            o('never', 'Never', '전혀'),
            o('rarely', 'Rarely', '드물게'),
            o('sometimes', 'Sometimes', '가끔'),
            o('often', 'Often', '자주'),
            o('always', 'Almost always', '거의 항상'),
            o('unknown', 'I cannot tell', '알 수 없음'),
          ],
          required: true,
        },
        {
          id: 'policy',
          kind: 'choice',
          text: t('Does your school have a written policy on students using AI?', '학교에 학생의 AI 사용에 관한 문서화된 방침이 있나요?'),
          options: [o('yes', 'Yes', '있음'), o('no', 'No', '없음'), o('unsure', 'Not sure', '잘 모름')],
          required: true,
        },
      ],
    },
    {
      title: t('Academic integrity', '학업 윤리'),
      questions: [
        {
          id: 'integrity_concern',
          kind: 'scale',
          text: t('How concerned are you about AI and academic integrity in your classes?', '수업에서 AI와 학업 윤리 문제를 얼마나 걱정하시나요?'),
          low: t('Not concerned', '걱정하지 않음'),
          high: t('Very concerned', '매우 걱정함'),
          required: true,
        },
        {
          id: 'suspected',
          kind: 'choice',
          text: t('In the last year, have you received work you suspected was produced by AI?', '지난 1년 동안 AI가 만든 것으로 의심되는 과제를 받은 적이 있나요?'),
          options: [
            o('no', 'No', '없음'),
            o('once', 'Once or twice', '한두 번'),
            o('several', 'Several times', '여러 번'),
            o('regularly', 'Regularly', '정기적으로'),
          ],
          required: true,
        },
        {
          id: 'response',
          kind: 'multi',
          text: t('When you suspected it, what did you do? Choose all that apply.', '의심이 들었을 때 어떻게 하셨나요? 해당하는 것을 모두 고르세요.'),
          options: [
            o('talked', 'Talked with the student', '학생과 이야기함'),
            o('explain', 'Asked the student to explain the work', '학생에게 과제를 설명하게 함'),
            o('detector', 'Used a detection tool', '탐지 도구를 사용함'),
            o('referred', 'Referred it under the school policy', '학교 방침에 따라 보고함'),
            o('changed', 'Changed the assessment afterwards', '이후 평가 방식을 바꿈'),
            o('nothing', 'Nothing', '아무것도 하지 않음'),
            o('never', 'It has not happened', '그런 일이 없었음'),
          ],
        },
        {
          id: 'assessment_changed',
          kind: 'choice',
          text: t('Have you changed how you assess because of AI?', 'AI 때문에 평가 방식을 바꾸셨나요?'),
          options: [o('no', 'No', '아니요'), o('little', 'A little', '조금'), o('substantially', 'Substantially', '많이')],
          required: true,
        },
      ],
    },
    {
      title: t('Confidence', '자신감'),
      questions: [
        {
          id: 'confidence_use',
          kind: 'scale',
          text: t('How confident are you using AI tools yourself?', 'AI 도구를 직접 쓰는 데 얼마나 자신이 있으신가요?'),
          low: t('Not at all confident', '전혀 자신 없음'),
          high: t('Very confident', '매우 자신 있음'),
          required: true,
        },
        {
          id: 'confidence_detect',
          kind: 'scale',
          text: t('How confident are you in recognising AI-produced student work?', 'AI가 만든 학생 과제를 알아보는 데 얼마나 자신이 있으신가요?'),
          low: t('Not at all confident', '전혀 자신 없음'),
          high: t('Very confident', '매우 자신 있음'),
          required: true,
        },
        {
          id: 'confidence_teach',
          kind: 'scale',
          text: t('How confident are you in teaching students to use AI responsibly?', '학생에게 AI를 책임 있게 쓰는 법을 가르치는 데 얼마나 자신이 있으신가요?'),
          low: t('Not at all confident', '전혀 자신 없음'),
          high: t('Very confident', '매우 자신 있음'),
          required: true,
        },
        {
          id: 'support',
          kind: 'multi',
          text: t('What would help most? Choose all that apply.', '무엇이 가장 도움이 될까요? 해당하는 것을 모두 고르세요.'),
          options: [
            o('training', 'Training on the tools', '도구 사용 연수'),
            o('policy', 'Clear school policy', '명확한 학교 방침'),
            o('examples', 'Example assignments designed for AI', 'AI를 고려해 설계한 과제 예시'),
            o('time', 'Time to redesign assessment', '평가를 다시 설계할 시간'),
            o('guidance', 'Guidance for talking with students', '학생과 대화하기 위한 지침'),
            o('none', 'Nothing in particular', '특별히 없음'),
          ],
        },
      ],
    },
    {
      title: t('Anything else', '그 밖에'),
      questions: [
        {
          id: 'comments',
          kind: 'text',
          text: t('Is there anything else you would like to say about AI in your classroom?', '교실 속 AI에 관해 더 하고 싶은 말씀이 있나요?'),
          help: t('Please do not include names of students, colleagues or your school.', '학생, 동료, 학교의 이름은 적지 말아 주세요.'),
          maxLength: 2000,
        },
      ],
    },
  ],
};

export const ALL_QUESTIONS: Question[] = SURVEY.sections.flatMap((s) => s.questions);
