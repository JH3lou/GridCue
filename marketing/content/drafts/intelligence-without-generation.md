---
status: draft
owner_approved: no
---

> The owner's early draft and notes, verbatim, 2026-12-01. Not edited or ready to publish. Known fixes are in `docs/planning/brand-and-editorial-grill.md` (round 1, question 11, and the source table).

I think this should be the inaugural article for GridCue Concepts — an editorial section exploring how software should be designed in an age of intelligent systems.

The strongest thesis is actually a little broader than building agentic experiences without LLMs:

We have conflated intelligence with generation, and in doing so, overlooked an entire class of intelligent software experiences that don’t require generating anything.

That is a defensible, interesting argument. It challenges the prevailing approach without dismissing generative AI, introduces readers to an emerging model architecture, and gives GridCue a natural reason to exist.

Editorial direction

GRIDCUE / CONCEPTS / 001

Intelligence Without Generation

Building agentic user experiences beyond large language models.

Perspectives on intelligent software

7 min read

Other potential titles, depending on how provocative you want to be:

* Not Everything Needs a Language Model
* The Best AI Interface Might Not Be Generative
* Beyond the Chatbot: A Different Architecture for Intelligent Software
* Your Application Doesn’t Need an AI That Can Write Poetry
* The Intelligence Between Intent and Action
* Building Agentic Experiences Without Generative AI
* The Case for Non-Generative Intelligence

I’d choose Intelligence Without Generation. It’s distinctive enough to establish an editorial identity, while the subtitle communicates the technical subject.

Article draft

Intelligence Without Generation

Building agentic user experiences beyond large language models.

Imagine opening a portfolio management application and typing:

Show me taxable accounts with more than 10% in a single position, group them by advisor, and put the largest concentrations first.

A second later, the application rearranges itself. Filters appear. Columns are grouped. Accounts are sorted. You are looking at exactly the information you wanted.

There is no chatbot. No generated explanation. No autonomous agent clicking its way through the interface. No need to send thousands of account records to a language model.

The software simply understood what you wanted and responded.

Is that an AI-powered experience? Absolutely.

Does it require generative AI?

Not necessarily.

We have confused intelligence with generation

The extraordinary success of large language models has shaped how an entire generation of developers thinks about artificial intelligence.

When we want to make an application intelligent, our instinct is to reach for an LLM. We write a system prompt, describe our application, define some tools, request structured output, validate the response, and hope the model does what we intended.

It works remarkably well. But it is worth examining what we are actually asking the model to do.

Consider a few ordinary tasks:

* Identify which customer a support request refers to.
* Determine whether an incoming document is an invoice or a contract.
* Extract an amount and a date from a sentence.
* Choose the appropriate workflow for a request.
* Identify which column a user wants to sort.
* Determine whether an agent should proceed or ask for clarification.

None of these inherently requires the generation of language.

They require recognition, classification, extraction, selection, or judgment.

We have been using systems capable of writing novels, developing software, and reasoning through complex scientific problems to answer questions that often resemble intelligent versions of a switch statement.

The question isn’t whether a large language model can perform these tasks. It clearly can.

The question is whether generation is the right computational primitive for the job.

The intelligent switch statement

Traditional software is remarkably good at knowing what to do once it knows which condition is true.

If an invoice exceeds a particular amount, require approval. If an account breaches a threshold, create an alert. If a user selects a column, sort the table.

The problem has always been translating messy, human information into the precise conditions that software understands.

Consider the seemingly simple instruction:

Handle this as a priority.

A conventional program needs an explicit priority field. A generative model might produce a JSON object describing the request. But what the application actually needs is a decision: does this request meet our definition of high priority?

That decision can be represented as a bounded question.

Given the request, select one:

* Critical
* High
* Normal
* Low
* Insufficient information

The software defines the possible answers. The model contributes semantic judgment. The application retains control of what happens next.

The result resembles a new kind of software primitive: a conditional statement that can understand meaning rather than simply compare values.

And much of the potential for intelligent software lives inside these little moments.

A different kind of model

The industry is beginning to recognize that not every intelligent task belongs inside a text-generation system.

In June 2025, researchers from NVIDIA and Georgia Tech published Small Language Models are the Future of Agentic AI. Their argument was that many of the recurring tasks inside agentic systems are sufficiently narrow that smaller, specialized models may be more practical than general-purpose LLMs.

Anthropic made a related observation in its guide to building effective agents. Routing requests between specialized workflows can be accomplished by either an LLM or a traditional classification model.

But model size is only part of the story.

An even more interesting question is whether the model needs to generate tokens at all.

Consider GLiNER, a research project introduced in 2023 and published at NAACL in 2024. It uses a bidirectional transformer to extract entities from text in parallel, rather than relying on sequential text generation. Its authors demonstrated competitive performance against substantially larger language models on several entity-recognition benchmarks.

More recently, TypeSafe AI introduced Jev, a model designed around structured decisions rather than generated text.

TypeSafe calls this class of architecture System One models.

Instead of asking a model to formulate an answer as a string, developers supply information alongside typed questions. The model evaluates those questions and returns structured answers and, where supported, probability distributions or confidence estimates.

It is a fundamentally different interaction with machine intelligence.

One approach asks a model to construct an answer. The other asks it to resolve a decision within a space the developer has already defined.

Neither approach is universally better. But for a surprising number of software interactions, the latter is precisely what we need.

Agentic doesn’t have to mean autonomous

Much of the current conversation around agents assumes that intelligent software must independently pursue goals, operate tools, and complete entire workflows.

That is one form of agency. It is not the only useful way to bring agentic behavior into an application.

There is another opportunity hiding in the software we already use: reducing the distance between a person’s intention and the application’s capabilities.

Think about a typical enterprise application. It might contain hundreds of controls, dozens of views, complex filtering systems, menus, configuration options, and domain-specific workflows.

All that functionality already exists.

The user simply has to know how to operate it.

A person who understands their business perfectly may still spend minutes navigating an interface to express something they could communicate to a colleague in five seconds.

What if the application understood that intention directly?

This doesn’t require replacing the existing interface. It requires another way of interacting with it.

A conventional interface lets users express their intent through controls. An intelligent interface can also let users express it through meaning.

Both should lead to the same underlying application behavior.

The interface is the answer

One of the more curious consequences of the chatbot era is our tendency to treat conversation as the destination for every intelligent interaction.

Ask a question about a dataset, and a chatbot summarizes it.

Request an account view, and a chatbot describes which accounts match.

Ask for a report, and a chatbot tells you how it would generate one.

But in many applications, the most useful response isn’t language. It is a change in the application’s state.

When I ask to see overdue invoices, I want to see overdue invoices.

When I ask to compare accounts by concentration, I want the application arranged so I can make that comparison.

When I ask to find an operational exception, I want to investigate the exception, not read a paragraph explaining that it exists.

The answer should become something I can interact with.

This idea has roots that predate modern generative AI by decades. In his 1999 paper on mixed-initiative user interfaces, Microsoft researcher Eric Horvitz explored how automated services could complement direct manipulation rather than replace it.

More recently, Microsoft’s 2019 guidelines for human-AI interaction reinforced principles such as supporting efficient correction and making it possible for users to recover from imperfect AI behavior.

These ideas deserve renewed attention.

Intelligent interfaces should preserve the user’s ability to inspect, refine, correct, and control the result.

Sometimes the best response an AI system can give is a better interface.

From intent to application state

This is the idea we’ve been exploring with GridCue.

A data grid is an interesting starting point because its capabilities are already well defined. It knows its columns, data types, available filters, grouping options, and sorting mechanisms.

There is no reason to give a model unrestricted control over that environment.

Instead, we can describe what the application is capable of doing and ask a model to help determine which of those capabilities correspond to the user’s request.

Consider the portfolio management example from the beginning of this article.

The intelligent part of the system needs to resolve several questions:

* Which account category did the user refer to?
* Which field represents concentration?
* What comparison is being requested?
* What threshold was specified?
* Which column should be used for grouping?
* What is the intended sort order?

These are relatively narrow semantic decisions.

Once resolved, ordinary software can assemble a typed view plan, check it against the application’s schema and permissions, preview the proposed changes, and apply them through the same underlying mechanisms that power the existing grid.

GridCue uses this architecture, with Jev as its first semantic decision provider. Its normal resolution path does not require sending the underlying dataset to the model.

The model helps interpret the instruction. The application retains responsibility for execution.

Importantly, the result remains a normal data grid. The user can adjust a filter manually, change the sort order, undo the proposed changes, or continue exploring.

Intelligence becomes another interaction mechanism rather than a separate destination inside the product.

The same software, two kinds of users

There is a second implication of this architecture that might ultimately be even more important.

Increasingly, applications will serve both humans and software agents.

Humans will continue using buttons, tables, forms, dashboards, keyboards, and natural language. Agents will interact with APIs, tools, structured state, and machine-readable capabilities.

We should resist the temptation to build completely separate applications for these two audiences.

Consider an agent that needs to prepare a portfolio review for a human colleague.

It could independently manipulate a browser, locate the correct filters, navigate the relevant menus, and attempt to leave the application in the desired state.

Alternatively, the application could expose a structured capability for constructing the view directly.

The agent could propose the same typed view plan that a human’s natural-language request would produce. The application could validate that plan using the same rules. The human could then inspect and refine the resulting view.

The model used to interpret human language might not even be necessary for the agent. If it already knows the required operation, it can express that operation directly.

This is where the distinction between an intelligent interface and an agent-accessible application begins to disappear.

Both become consumers of the same underlying capability layer.

That layer is arguably a more durable investment than any particular model integration.

Models will change. Interfaces will evolve. Agents will become more capable.

The application’s understanding of what it can do, what it permits, and how those operations are executed should outlive all of them.

Where generative models still belong

There are plenty of tasks where the flexibility of a generative language model is indispensable.

Writing a research report. Synthesizing conflicting information. Investigating an unfamiliar problem. Developing a strategy. Planning a complex sequence of actions when the necessary steps are not known in advance.

These tasks benefit from the ability to construct new representations, explore alternatives, and reason across broad contexts.

But a system performing these tasks will frequently encounter smaller decisions along the way.

Which document should I retrieve? Does this record meet the criteria? Which tool should I invoke? Has the prerequisite been satisfied?

A sophisticated agentic system can combine generative reasoning with specialized decision models, extraction models, conventional algorithms, and deterministic software.

There is no requirement for one model to perform every part of the work.

Equally, a non-generative model is not automatically correct simply because its output is structured. It can misunderstand an instruction, select the wrong option, or express misplaced confidence.

Developers still need representative evaluations, sensible confidence thresholds, clarification paths, and application-level validation.

The goal is not to eliminate uncertainty. It is to put uncertainty in a part of the system where it can be measured and managed.

Intelligence as infrastructure

The most interesting future for artificial intelligence in software may not be a future in which every application has a chatbot.

It may be one in which intelligence quietly becomes part of the application itself.

A search field understands meaning. A workflow recognizes an exception. A form understands a document. A dashboard rearranges itself around a question. An agent prepares a view that a human can immediately investigate.

Some of these experiences will use large language models. Others will use specialized classifiers, extraction models, embeddings, decision models, or techniques that have existed for decades.

The user may never know which technology is responsible.

And that is perfectly fine.

We don’t celebrate an application because it uses a database. We celebrate what the application allows us to accomplish.

Perhaps artificial intelligence should eventually disappear into software in much the same way.

The most important question for developers is no longer simply:

How can we add AI to this application?

It is:

Where does this application need intelligence, and what is the simplest form of intelligence that can provide it?

The answer won’t always be a language model.

Sometimes, all you need is a decision.

Suggested visuals for the article

I would break up the article with three original editorial diagrams rather than generic AI imagery. They should communicate the architectural ideas and establish a recognizable visual language for GridCue Concepts.

Figure 1 — Two approaches to machine intelligence

Different computational primitives for different problems. Both architectures require semantic and application-level validation.

Figure 2 — Intelligence between intent and action

The model resolves ambiguity. Software governs what happens.

Figure 3 — One capability layer, multiple interfaces

Build capabilities once. Make them accessible to both humans and agents.

I think the third diagram is particularly important. It represents a larger architectural thesis that GridCue could continue exploring well beyond data grids.

Research backing the article

I reviewed the current GridCue repository and README alongside the following external research. These sources give the article genuine intellectual grounding without turning it into an academic paper.

Small Language Models are the Future of Agentic AI⁠￼

NVIDIA Research & Georgia Tech · 2025

Supports the argument that heterogeneous architectures and specialized models may be more appropriate for routine agentic workloads. It is a position paper rather than proof that smaller models universally outperform larger ones. research.nvidia.com

Introducing System One Models & Jev⁠￼

Diogo Almeida, TypeSafe AI · September 15, 2026

The primary source for the distinction between generative models and typed, probabilistic decision models. Especially relevant to GridCue’s architecture. TypeSafe AI Blog +1

GLiNER: Generalist Model for Named Entity Recognition using Bidirectional Transformer⁠￼

NAACL · 2024

Concrete research evidence that non-autoregressive architectures can perform useful semantic extraction and compete with larger generative models on specific tasks. aclanthology.org

Building Effective Agents⁠￼

Anthropic · December 2024

Supports composable, appropriately scoped agent architectures and explicitly acknowledges conventional classification as a viable routing mechanism. anthropic.com

Principles of Mixed-Initiative User Interfaces⁠￼

Eric Horvitz · CHI 1999

Provides historical grounding for combining intelligent automation with direct manipulation. This is particularly valuable because it demonstrates that the article’s UX philosophy is more than a reaction to current AI trends. microsoft.com

Guidelines for Human-AI Interaction⁠￼

Amershi et al. · CHI 2019

Supports the emphasis on human control, efficient correction, uncertainty management and recoverable interactions. microsoft.com

GridCue source repository⁠￼

Current project implementation

Verified the intent-to-view architecture, closed-world schema, Jev integration, preview mechanisms, adapter independence and view-only product boundary against the repository’s README.

I deliberately avoided repeating vendor-reported performance multipliers or claiming that decision models cannot make mistakes. Those claims would require stronger independent evaluation. I also treated direct agent access to GridCue’s capability layer as an architectural opportunity rather than claiming that a complete agent integration already ships.

The bigger opportunity: GridCue Concepts

I wouldn’t make this a conventional product blog. I’d create two distinct editorial categories.

gridcue.dev/concepts

Concepts

Perspectives on intelligence, interfaces, agency, and the future of software.

Thought leadershipArchitectural ideasResearch-informed essays

gridcue.dev/blog

Engineering

Practical lessons from building intelligent application infrastructure.

Technical deep divesIntegration guidesReleases and experiments

The Concepts section should be something people would read even if they had no intention of installing GridCue.

Potential follow-up articles:

Article	Central thesis
The Interface Is the Answer	AI should manipulate useful application state, not default to conversation.
Software Has a New Kind of User	Applications must increasingly serve both humans and agents.
The Capability Layer	Application functionality should be defined independently of the interface that invokes it.
The Model Proposes. The Code Decides.	Probabilistic interpretation and deterministic execution belong in different architectural layers.
The Intelligent Switch Statement	Semantic decisions represent a new primitive for conventional programming.
The Case for Boring AI	Reliable, narrowly scoped intelligence may create more practical value than impressive autonomous demonstrations.
Beyond the Chatbox	Natural language should become an interaction primitive throughout software.
Why Your AI Doesn’t Need Your Data	Many intent-resolution tasks require schema and context rather than the underlying records.
Designing for Uncertainty	Confidence, clarification, preview and reversibility should be first-class interface concepts.
Stop Building Agents. Start Building Capabilities.	Agent-compatible infrastructure can be more durable than an individual autonomous agent.

Publishing metadata

Field	Recommendation
Publication	GridCue Concepts
Article title	Intelligence Without Generation
Subtitle	Building agentic user experiences beyond large language models
Slug	/concepts/intelligence-without-generation
Author	GridCue
Category	Perspectives
Tags	Agentic UX, System One Models, AI Architecture, Human-Computer Interaction

Meta description: Explore how classification, extraction, decision models, and deterministic execution can power intelligent, agentic user experiences without relying on generative language models.

How I would promote the article

The article itself becomes an anchor for GridCue’s new social accounts.

We’ve been using models capable of writing novels and developing software to answer questions that often resemble intelligent versions of a switch statement.

What if generation isn’t the right computational primitive for much of intelligent software?

Our first essay explores decision models, agentic interfaces, and an alternative architecture for bringing intelligence into applications.

Intelligence Without Generation.

gridcue.dev/concepts/intelligence-without-generation

Another post could focus on the human-versus-agent argument.

Applications increasingly have two kinds of users: humans and agents.

Humans communicate through controls and natural language.

Agents communicate through structured tools and APIs.

Both should interact with the same underlying application capabilities.

Build the capability once. Give each user the interface they need.

The long-term brand opportunity here is that GridCue doesn’t need to own the entire solution to own a meaningful part of the conversation.

GridCue is a concrete implementation of an emerging philosophy about intelligent software. The Concepts publication can explore that philosophy in much greater depth, build an audience around it, and give developers a reason to follow GridCue regardless of which data grid they currently use.
