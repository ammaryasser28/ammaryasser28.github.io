# Structured answers

One block per question. The build turns them into the answer layout on the site.

```
@@ <question id>                 # existing question (id = first 8 hex of sha1 of the English question)
@@ new <topic> <Junior|Mid> <track:Note_title_with_underscores | ->   # a new question
@@ drop <question id>            # remove a question
Q: question            (new questions only)
TIP: what the interviewer wants to hear   (optional on existing questions, replaces the old one)
S: the answer in one line
T: header :: header :: header   (first T line is the header row; optional)
T: cell :: cell :: cell
P: Label :: text               (key points, shown as cards)
M: the common mistake
DG<<                           (optional mermaid diagram, new questions only)
...
>>
-- ar
(same keys in Arabic; same number of P lines and the same table shape)
```

Inline `code` in backticks is shown as code.
