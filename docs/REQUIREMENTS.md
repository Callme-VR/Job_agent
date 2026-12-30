# Requirements — Alumnx AI Labs | AI FDE Talent Hunt

Source: *Alumnx AI Labs | AI FDE Talent Hunt | Participant Guide* (11 pages).

## At a Glance
- **Participation:** Solo (individual)
- **Starts:** Tuesday, 29 December 2026, 11:00 AM IST
- **Agent Architecture Form (flowchart):** By **2 January 2027** (unlocks Gemini API credits for eligible participants)
- **Submission Deadline:** **Sunday, 3 January 2027, 23:59:59 IST**
- **Results:** Top 2 announced as paid 2-month FDE interns on 7 January 2027; Top 10 get interview calls; 3rd–5th get personal referrals from Vijender; every participant gets a certificate.
- **Role Mindset (FDE):** Treat Alumnx AI Labs as your customer. A smaller product that works beats a bigger one that breaks.

## Mandatory Deliverables
1. **Deployed application URL** (with test login if one is needed)
2. **GitHub repository link** with a `README.md` explaining how to run the project
3. **Explanation video**, 2 to 3 minutes

## Scope 1: Knowledge-Based Conversational Agent (Must Have)
- Primary source: Alumnx AI Labs Knowledge Base Google Doc (founders, courses/programs, cohorts, cohort success stories, organizational info).
- Web-based WhatsApp-style chat experience (real WhatsApp API is **not** required).
- If the answer is **not** in the Knowledge Base, explicitly say so — do **not** make up an answer.
- Support continuous multi-turn conversations and maintain context across messages.
- Maintain persistent conversation history and memory **across sessions**.
- Track token consumption per conversation: **input tokens, output tokens, stage-wise usage, and estimated costs**.
- Provide token usage & cost breakdowns at **both query and conversation levels**.

## Scope 2: Resume Analysis & Job Recommendations (Must Have)
- Allow users to upload resumes in **PDF or Word (`.docx`)** format through the chat interface.
- Analyze uploaded resumes to identify **skills, experience, and qualifications**.
- Retrieve relevant job opportunities from the **Alumnx AI Labs Jobs portal via MCP** from your own agent (not via Claude).
  - Allowed tools: `search_jobs_by_keyword`, `search_jobs_by_resume`.
  - Forbidden tool: **`post_job`** (creates real submissions on the portal).
- Display recommended jobs with the **job link returned by the portal**.
- **Evaluation warning:** Returning `search_jobs_by_resume` results unchanged earns only basic marks — implement custom analysis, filtering, and ranking.

## Scope 3: Analytics Dashboard, Feedback & Sentiment (Must Have)
- Display different **types of questions** users are asking.
- Show **sentiment analysis** of conversations.
- Track **user satisfaction and feedback distribution**.
- Display **token consumption and estimated costs**.
- Provide **conversation-level analytics**.
- Collect explicit user feedback: **`Happy`**, **`Neutral`**, **`Not happy`**.
- Perform independent **AI-based sentiment evaluation** when the user does not provide feedback.
- Clearly distinguish between:
  - **`Human Provided`** — feedback explicitly submitted by the user.
  - **`AI Evaluated`** — sentiment inferred by the agent based on conversation context.

## Evaluation Rubric (100 Points)
- **Working product (30 pts):** Must-have parts work start to finish on the live link.
- **Answer & job-match quality (25 pts):** Accurate KB-grounded answers; jobs genuinely fit the resume.
- **Technical decisions (20 pts):** Sensible design, readable code, clear reasoning.
- **Architecture, video & explanation (15 pts):** Customer understanding and simple, clear explanation.
- **Cost & security (10 pts):** Token costs tracked; API keys, MCP link, and resumes handled safely.

## Rules
- **Resumes:** Test only with your own resume or a made-up one. Never upload anyone else's.
- **Keys & links:** Keep API keys and your personal MCP link in environment variables only. Never commit them to code, GitHub, or show them in your demo video.
- **Jobs portal:** Read/search only. Never call `post_job`.
- **Tech choices:** Open choice — explain your choices and tradeoffs clearly.
- **Visual references:** Screenshot facts/numbers in the guide are dummy data only. Use real KB facts and real app metrics.

## Provided External Links (Click/Verify from Original PDF)
- **Alumnx Jobs Portal:** `https://alumnx.com/jobs` (sign in with Google → *Connect through MCP*)
- **Agent Architecture Form (by 2 Jan):** `https://forms.gle/6LDgVJLk9NKWiH869`
- **Deliverables Form (by 3 Jan):** `https://forms.gle/qhPwLFgRcu87NuwNA`
- **Knowledge Base Google Doc:** `https://docs.google.com/document/d/12lz4L7rbOod86ouZ_ir5pd_uwySbnuw6uUKwNaZcd84/edit?usp=sharing`
- **About Alumnx AI Labs Google Doc:** `https://docs.google.com/document/d/1XV5_rqBboCG7tc4SBrIL7GI1VSVTtpEV2TO4MIVrtyk/edit?usp=sharing`
- **WhatsApp Community:** `https://chat.whatsapp.com/IqvSblln3sbDHO5sHVXFPJ`
