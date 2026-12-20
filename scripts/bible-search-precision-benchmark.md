# Bible search precision benchmark

Live Upstash dense queries across verse and window namespaces, 19 December 2026. The expected references come from the existing evaluation set. Scores are raw vector similarity scores. The route is the proposed confidence decision, without calling Gemini.

| Query | Raw top result | Score | Expected references | Route |
| --- | --- | ---: | --- | --- |
| judas dying | Jeremiah 14:2 | 0.822 | Matthew 27:3-5; Acts 1:18-19 | Gemini |
| Judah mourns and its gates languish | Jeremiah 14:2 | 0.893 | Jeremiah 14:2 | Vector |
| what does expect from man | Lamentations 3:26 | 0.787 | Micah 6:8; Deuteronomy 10:12-13; Ecclesiastes 12:13 | Gemini |
| what does the Lord require of me | Psalms 90:17 | 0.800 | Micah 6:8; Deuteronomy 10:12-13 | Gemini |
| everyone leaves me but God stays | 1 John 2:17 | 0.803 | Hebrews 13:5; Psalms 27:10 | Gemini |
| God gives strength when I am weak | 2 Samuel 22:33 | 0.849 | Isaiah 40:29-31; 2 Corinthians 12:9-10 | Gemini |
| don't worry about tomorrow | Matthew 6:34 | 0.828 | Matthew 6:34; Philippians 4:6-7 | Gemini |
| how many times should I forgive someone | Matthew 18:21 | 0.823 | Matthew 18:21-22 | Gemini |
| love is patient and kind | 1 Corinthians 13:4 | 0.881 | 1 Corinthians 13:4-7 | Vector |
| how can I get wisdom from God | Proverbs 4:5 | 0.817 | James 1:5; Proverbs 2:6 | Gemini |
| God loved the world and gave his son | John 3:16 | 0.880 | John 3:16 | Vector |
| I can do all things through Christ | Philippians 4:13 | 0.886 | Philippians 4:13 | Vector |
| the Lord is my shepherd | Psalms 23:1 | 0.855 | Psalms 23:1 | Gemini |
| Jesus cried at the tomb of Lazarus | John 11:35 | 0.836 | John 11:35 | Gemini |
| how should I treat my enemies | Matthew 5:44 | 0.828 | Matthew 5:44; Luke 6:27-28 | Gemini |
| how do I know God hears prayer | Psalms 66:19 | 0.830 | 1 John 5:14; Jeremiah 33:3 | Gemini |
| be quick to listen and slow to anger | James 1:19 | 0.865 | James 1:19 | Gemini |
| how can I have peace when anxious | John 14:27 | 0.784 | Philippians 4:6-7; 1 Peter 5:7 | Gemini |
| where does help come from | Psalms 121:1 | 0.801 | Psalms 121:1-2 | Gemini |
| God's word is a lamp for my feet | Psalms 119:105 | 0.892 | Psalms 119:105 | Gemini, then possible fallback |
| what is the greatest commandment | Matthew 22:36 | 0.836 | Matthew 22:37-39; Mark 12:29-31 | Gemini |
| faith without works is dead | James 2:17 | 0.856 | James 2:17; James 2:26 | Gemini |
| nothing can separate us from God's love | Romans 8:39 | 0.842 | Romans 8:38-39 | Gemini |
| what is the fruit of the Spirit | Galatians 5:22 | 0.817 | Galatians 5:22-23 | Gemini |
| how should I pray | Matthew 6:7-11 | 0.834 | Matthew 6:9-13; Luke 11:2-4 | Gemini |
| I have sinned how can I be forgiven | 1 Samuel 15:25 | 0.835 | 1 John 1:9; Acts 3:19 | Gemini |
| God works things together for good | Job 33:29 | 0.853 | Romans 8:28 | Gemini |
| come to me if you are tired and burdened | Psalms 55:2 | 0.810 | Matthew 11:28-30 | Gemini |
| how do I resist temptation | Matthew 26:41 | 0.822 | 1 Corinthians 10:13; James 4:7 | Gemini |
| blessed are the peacemakers | Matthew 5:9 | 0.864 | Matthew 5:9 | Vector |
| be transformed by renewing your mind | Romans 12:2 | 0.832 | Romans 12:2 | Gemini |
| love your neighbor as yourself | Matthew 22:39 | 0.836 | Matthew 22:39; Galatians 5:14 | Gemini |
| how should husbands love their wives | Ephesians 5:28 | 0.844 | Ephesians 5:25 | Gemini |
| the Lord is close to the brokenhearted | Psalms 34:18 | 0.857 | Psalms 34:18 | Gemini |
| if God is for us who can be against us | Romans 8:31 | 0.887 | Romans 8:31 | Vector |
| why does God allow suffering | Lamentations 3:31-35 | 0.805 | Romans 5:3-5; James 1:2-4; Job 38:1-4 | Gemini |
| can a Christian lose salvation | Philippians 3:7-11 | 0.783 | John 10:28-29; Hebrews 6:4-6 | Gemini |
| be anxious for nothing | Luke 12:29 | 0.807 | Philippians 4:6-7 | Gemini |
| mathew 6:33 | Matthew 6:33 | 0.830 | Matthew 6:33 | Direct reference |
| John 3:16 | Romans 3:16 | 0.845 | John 3:16 | Direct reference |
| 1 corintians 13:4 | 1 Corinthians 16:4 | 0.808 | 1 Corinthians 13:4 | Direct reference |
| asdfghjkl | Ezekiel 3:9 | 0.703 | None | Gemini |

Raw top reference matched 22 of 42 queries. The confidence gate accepted 6 queries and all 6 top results matched the expected references. Of the remaining queries, one had a qualifying outage fallback, which matched the expected reference. These small-sample results do not establish general accuracy. The live application also normalizes queries and reranks candidates before applying the gate. Explicit references bypass both semantic routing and Gemini in the application.

## Live Gemini spot checks

The revised prompt was sent directly to Gemini 2.5 Flash Lite on 19 December 2026.

| Query | Model response |
| --- | --- |
| judas dying | Matthew 27:3-5; Acts 1:18-19 |
| what does expect from man | Micah 6:8 |
| asdfghjkl | Empty list |
