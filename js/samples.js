/* =========================================================
   IELTS 机考模拟系统 - 内置示例题目（无需联网即可一键加载）
   完整 JSON 格式见 samples/ 目录下的 .json 文件
   ========================================================= */
(function () {
  'use strict';

  const SAMPLE = {};

  /* ============ 听力示例 ============ */
  SAMPLE.listening = {
    "id": "sample_listening_1",
    "title": "听力示例测试（真题风格）",
    "duration_minutes": 40,
    "sections": [
      {
        "id": "s1",
        "title": "Section 1",
        "subtitle": "Questions 1-5",
        "instructions": "Complete the notes below. Write ONE WORD AND/OR A NUMBER for each answer.",
        "questions": [
          { "id": "l1", "type": "fill_blank", "question": "Customer name: ______", "answer": "Sarah Johnson", "score": 1 },
          { "id": "l2", "type": "fill_blank", "question": "Phone number: ______", "answer": "07700 900123", "score": 1 },
          { "id": "l3", "type": "multiple_choice", "question": "What kind of room does the customer want?",
            "options": ["A. A single room", "B. A double room", "C. A family room"], "answer": "B", "score": 1 },
          { "id": "l4", "type": "fill_blank", "question": "Number of nights: ______", "answer": "3", "score": 1 },
          { "id": "l5", "type": "multiple_choice", "question": "How will the customer pay?",
            "options": ["A. By cash", "B. By credit card", "C. By bank transfer"], "answer": "B", "score": 1 }
        ]
      },
      {
        "id": "s2",
        "title": "Section 2",
        "subtitle": "Questions 6-10",
        "instructions": "Answer the questions below with NO MORE THAN TWO WORDS AND/OR A NUMBER.",
        "questions": [
          { "id": "l6", "type": "fill_blank", "question": "What time does the museum open? ______", "answer": "9:30", "score": 1 },
          { "id": "l7", "type": "true_false_not_given", "question": "The museum has free entry on weekends.", "answer": "FALSE", "score": 1 },
          { "id": "l8", "type": "matching",
            "question": "Match each attraction with the correct opening day.",
            "options": ["A. Monday", "B. Wednesday", "C. Friday", "D. Sunday"],
            "items": [
              { "id": "l8a", "text": "The castle gardens", "answer": "B" },
              { "id": "l8b", "text": "The old railway", "answer": "D" },
              { "id": "l8c", "text": "The science centre", "answer": "A" }
            ] },
          { "id": "l9", "type": "fill_blank", "question": "The guided tour lasts ______ minutes.", "answer": "45", "score": 1 },
          { "id": "l10", "type": "multiple_choice", "question": "What is recommended to book in advance?",
            "options": ["A. The restaurant", "B. The evening concert", "C. The boat trip"], "answer": "B", "score": 1 }
        ]
      }
    ]
  };

  /* ============ 阅读示例 ============ */
  SAMPLE.reading = {
    "id": "sample_reading_1",
    "title": "阅读示例测试",
    "duration_minutes": 60,
    "sections": [
      {
        "id": "r1",
        "title": "Passage 1",
        "subtitle": "Questions 1-7",
        "instructions": "Read the passage below and answer the questions that follow.",
        "passage": "The History of Chocolate\n\nChocolate has a long and fascinating history. The earliest evidence of chocolate consumption dates back to around 1900 BC in Central America, where the ancient Maya and Aztec civilisations prized cacao beans so highly that they were used as currency. The beans were ground and mixed with water, chilli and spices to create a bitter drink called 'xocolatl'.\n\nWhen Spanish explorers brought cacao back to Europe in the sixteenth century, sugar was added to make the drink more palatable, and it quickly became fashionable among the nobility. By the nineteenth century, technological innovations such as the steam engine and the cocoa press allowed chocolate to be produced on a large scale and shaped into solid bars.\n\nToday, the global chocolate industry is worth billions of dollars. However, there are growing concerns about the environmental and social impact of cocoa farming, including deforestation and child labour. Many companies are now investing in sustainable farming programmes to address these issues.",
        "questions": [
          { "id": "rd1", "type": "multiple_choice", "question": "What was cacao used as in Central America?",
            "options": ["A. A medicine", "B. A form of currency", "C. A type of cloth", "D. A building material"], "answer": "B", "score": 1 },
          { "id": "rd2", "type": "fill_blank", "question": "The original chocolate drink was called ______.", "answer": "xocolatl", "score": 1 },
          { "id": "rd3", "type": "multiple_choice", "question": "When did cacao reach Europe?",
            "options": ["A. In the 14th century", "B. In the 16th century", "C. In the 18th century", "D. In the 20th century"], "answer": "B", "score": 1 },
          { "id": "rd4", "type": "true_false_not_given", "question": "Sugar was added to the chocolate drink when it arrived in Europe.", "answer": "TRUE", "score": 1 },
          { "id": "rd5", "type": "true_false_not_given", "question": "Chocolate bars could be mass-produced before the steam engine was invented.", "answer": "FALSE", "score": 1 },
          { "id": "rd6", "type": "true_false_not_given", "question": "The author personally enjoys eating chocolate every day.", "answer": "NOT GIVEN", "score": 1 },
          { "id": "rd7", "type": "fill_blank", "question": "The passage mentions concerns about deforestation and ______ in cocoa farming.", "answer": "child labour", "score": 1 }
        ]
      },
      {
        "id": "r2",
        "title": "Passage 2",
        "subtitle": "Questions 8-12",
        "instructions": "Match each researcher (8-12) with the correct finding.",
        "passage": "The Science of Sleep\n\nSleep is essential for physical and mental health. Scientists have identified a number of fascinating findings in recent years.\n\nDr. Elena Marsh of the University of Leeds discovered that people who slept for fewer than six hours per night were significantly more likely to catch a cold. Meanwhile, Professor Kenji Tanaka at Kyoto University showed that a short afternoon nap improved memory recall by up to 20 per cent.\n\nAt the University of Toronto, Dr. Sophia Reid found that irregular sleeping patterns were linked to a higher risk of heart disease. Finally, research by Dr. Paul Okafor in Chicago revealed that exposure to blue light from screens before bedtime suppressed the production of melatonin, the hormone that regulates sleep.",
        "questions": [
          { "id": "rd8", "type": "matching",
            "question": "Match each researcher with the correct finding.",
            "options": ["A. Found a link between short sleep and catching colds", "B. Found that naps improve memory", "C. Found irregular sleep raises heart disease risk", "D. Found blue light suppresses melatonin"],
            "items": [
              { "id": "rd8", "text": "Dr. Elena Marsh", "answer": "A" },
              { "id": "rd9", "text": "Professor Kenji Tanaka", "answer": "B" },
              { "id": "rd10", "text": "Dr. Sophia Reid", "answer": "C" },
              { "id": "rd11", "text": "Dr. Paul Okafor", "answer": "D" },
              { "id": "rd12", "text": "Which hormone regulates sleep?", "answer": "D" }
            ] }
        ]
      }
    ]
  };


  /* ============ 写作示例 ============ */
  SAMPLE.writing = {
    "id": "sample_writing_1",
    "title": "写作示例测试",
    "duration_minutes": 60,
    "tasks": [
      {
        "id": "w1",
        "title": "Task 1",
        "type": "task1",
        "word_limit": 150,
        "time_minutes": 20,
        "prompt": "The chart below shows the percentage of households in the UK owning different types of pets in 2010 and 2020.\n\nSummarise the information by selecting and reporting the main features, and make comparisons where relevant.\n\nWrite at least 150 words.",
        "chart_url": "",
        "sample_answer": "The bar chart compares the proportion of UK households owning three types of pets — cats, dogs and fish — in 2010 and 2020.\n\nOverall, cats were the most popular pets in both years, although the gap between cats and dogs narrowed over the decade. Fish ownership remained the least common throughout the period.\n\nIn 2010, 26% of households owned a cat, compared with 22% owning a dog and just 8% owning fish. By 2020, cat ownership had fallen slightly to 24%, while the figure for dog ownership rose to 23%. The proportion of households with fish increased only marginally, reaching 9%.\n\nIn conclusion, while the overall popularity of pet ownership stayed broadly stable, cats lost some ground to dogs between 2010 and 2020, and fish remained a minority choice."
      },
      {
        "id": "w2",
        "title": "Task 2",
        "type": "task2",
        "word_limit": 250,
        "time_minutes": 40,
        "prompt": "Some people believe that university students should study subjects that they are passionate about, while others think that universities should only offer subjects that are useful for future careers.\n\nDiscuss both these views and give your own opinion.\n\nWrite at least 250 words.",
        "sample_answer": "There is an ongoing debate about whether universities should allow students to follow their passions or focus exclusively on vocational subjects. While both positions have merit, I believe that a balance between the two is the most sensible approach.\n\nOn the one hand, studying a subject one is passionate about has clear benefits. Students who genuinely enjoy their field are more likely to stay motivated, work hard and produce high-quality research. History, philosophy and the arts, for example, develop critical thinking and creativity, which are highly valued by employers in a wide range of industries. Furthermore, many of the most important discoveries were made by researchers who were simply following their curiosity rather than chasing a job.\n\nOn the other hand, there is a strong practical argument for career-oriented education. With tuition fees rising around the world, many students need to be confident that their degree will lead to stable employment. Subjects such as engineering, medicine and computer science often lead directly to well-paid jobs, and universities have a responsibility to help graduates compete in the labour market.\n\nIn my view, universities should not be forced to choose between the two. A diverse curriculum that includes both liberal arts and vocational courses is the best way to serve both students and society. Students should be encouraged to combine their interests with practical skills — for instance, a student passionate about history could also take courses in data analysis.\n\nIn conclusion, although passion and career usefulness can sometimes seem to conflict, I believe the ideal university system integrates both, allowing individuals to develop both their interests and their employability."
      }
    ]
  };

  window.SAMPLE = SAMPLE;
})();

