---
title: "Is this a pigeon? (×300)"
date: 2026-12-13T22:47:00-08:00
tags:
- birds
- photography
- machine learning
- cloudflare
- ios
featured_image: "featured-collage.jpg"
description: "How a weekend project turned into a homemade ML model, a reverse geocoder that only knows birding spots, and a USPTO Statement of Use."
---

![Sunrise over Lake Michigan at Montrose Point Bird Sanctuary with a tiny bird silhouette against the sun](montrose-point-sunrise.jpeg)

About a year ago, I was taking bird photos at sunrise at [Montrose Point Bird Sanctuary](https://en.wikipedia.org/wiki/Montrose_Point_Bird_Sanctuary) in Chicago when a guy with a big lens asked if I'd seen anything cool. I told him:

> I just take the pictures and figure it out later, so I have no idea what I've seen.

He responded:

> Me too. You know it's called *reverse birding*, right? Normally people go out with an idea of what birds they want to see and then check them off, but what we do is the opposite, like we do the checklist *after* getting the pictures. So that makes it *reverse*.

He said it with so much confidence, I thought it had to be a real thing. When I got home, I looked up whether there were any "reverse birding" apps, only to find out *nobody actually uses the term*. The closest match was a 2012 blog post calling it ["shoot first, ask questions later" birding](https://www.shorebirder.com/2012/02/shoot-first-ask-questions-later.html), and the standard advice was basically "start a checklist[^checklist] while shooting, attach photos later."

But what if I wanted to use my 300+ pics to update my [life list](https://en.wikipedia.org/wiki/Life_list) all at once?

![Apple Photos search for "birds", showing hundreds of bird photos](photos-birds-grid.png "My photo library after a few birding trips.")

Of course, [Merlin](https://merlin.allaboutbirds.org/) is great, but it's phone-only and was not designed for batch processing hundreds of photos. Transferring camera photos to my phone and tapping through them one by one got old fast. For some reason there really wasn't a streamlined way to dump a batch of photos and update a life list in one pass.

[^checklist]: In birding, a *checklist* is a dated, location-tagged list of every species you saw or heard on a single outing. Sites like eBird turn those checklists into citizen-science migration and abundance data.

## A Spark

A few months later, a friend told me about [GitHub Spark](https://githubnext.com/projects/github-spark/) (now [retired](https://blog.github.com/changelog/2026-08-04-upcoming-deprecation-of-github-spark-on-github-com/) 🪦), which promised to build a full-stack web app from a prompt:

![GitHub Spark promotional image from early 2026](github-spark-promo.png "GitHub Spark's pitch in early 2026.")

I figured nothing on the market solved the *reverse birding* problem well, so maybe I could just prompt a bespoke batch bird-ID app into existence as a fun weekend project. In early 2026, it turned out not to be quite that simple:

![GitHub commit log showing repeated Spark prompts trying to get cropping and bird ID working](spark-commits.png "Spark commits each prompt as a git commit message, so the repo history starts with me pleading with it.")
{.post-img-border}

Spark was good enough to prove the the basic concept. But, within hours, I started remoting into the underlying Codespace and using regular coding agents to build the app properly. About a week later I migrated the whole app off Spark onto [Cloudflare Pages](https://developers.cloudflare.com/pages/), [D1](https://developers.cloudflare.com/d1/), and later [Workers](https://developers.cloudflare.com/workers/)[^cloudflare]. Then [https://wingdex.app](https://wingdex.app) was live.

![WingDex web app dashboard in early 2026 showing 69 observed species and recent outings](wingdex-early-2026.png "WingDex in early 2026.")

The app architecture is what you'd expect for a weekend-ish project: not much more than a thin API wrapper.

![System architecture in early 2026: client sends photos and GPS to Cloudflare Worker, backed by D1 and R2 BirdLife range maps, calling OpenAI and Geoapify](arch-may2026.svg)

It did solve the reverse birding problem like how I wanted:

- Drop a batch of photos in, and the app reads each photo's EXIF timestamp and GPS coordinates to cluster them into *outings*, where each outing is a single birding walk or trip stop like "Montrose Point" or "Union Bay".
- Each photo went to OpenAI (`gpt-4.1-mini`, escalating to `gpt-5-mini` when unsure) along with its latitude, longitude, and month, returning structured JSON candidates, a crop box, and plumage notes ([xkcd 1425](https://xkcd.com/1425/) has aged well).
- Every species maps to eBird's taxonomy so life lists and checklists import and export cleanly as eBird CSVs.

Using a frontier LLM for bird ID feels ridiculous in hindsight. I had no real sense of how accurate it was, and each photo took around 5 seconds. It also ignored geography sometimes and suggested birds like a Western Cattle Egret in Taiwan. I was footing the ~$0.003-per-photo API bill myself so anyone could sign up and use it for free. That was fine while volume stayed tiny and nobody turned my site into a free OpenAI proxy, though it also meant the app couldn't work offline. Still, it worked well enough to be useful for me.

[^cloudflare]: Moving to Cloudflare was partly a lesson from my [HDMI-CEC post](/posts/hdmi-cec/) hitting Hacker News, which pushed this site's old host into paid usage. Designing around Cloudflare's free tier meant a surprise traffic spike wouldn't turn into a surprise bill, except paying OpenAI per photo broke that rule.

<div class="post-img-pair">

![A Nashville Warbler perched among stems and purple asters at Montrose Point Bird Sanctuary](nashville-warbler-montrose.jpeg "I took this at Montrose Point and was told it's a Nashville Warbler.")

![WingDex identification screen matching the photo to Nashville Warbler at 98% confidence](wingdex-nashville-warbler.png "WingDex agrees, 98% confidence, and a new lifer.")
{.post-img-border}

</div>

## Trademark as a forcing function

I had originally called the app "Bird-Dex", realized there were already a dozen BirdDex variants out there, and felt pretty pleased with myself when I landed on **"WingDex"**. I briefly asked ChatGPT for a Windex-inspired logo and got about what you'd expect:

![Four Windex-style WingDex logos generated by ChatGPT, complete with sparkling blue ovals and birds](windex-logos.png "ChatGPT's take on a Windex-inspired birding logo. Discarded.")
{.post-img-medium}

I abandoned the cleaning-product aesthetic immediately and ended up drawing a clean green bird icon and custom [SF Symbols](https://developer.apple.com/sf-symbols/) myself in [Inkscape](https://inkscape.org/):

![WingDex icon and SF Symbol variants in Inkscape](inkscape-wingdex-icon.png "Iterating on the WingDex icon and SF Symbols in Inkscape.")

Then my wife pointed out there was already [a butterfly-identifier app called WingDex](https://en.wikipedia.org/wiki/Is_this_a_pigeon%3F) on the App Store. Its developer had cranked out dozens of generic `*Dex` apps, though that one has since disappeared. Since I didn't want to rename again, I decided the easiest next step was to file a US trademark: the live web app as "in use", and a not-yet-built iOS app as ["intent to use"](https://www.uspto.gov/trademarks/apply/intent-use-itu-applications).

It turns out USPTO filings are public and get scraped within hours. The next morning, a call from Manassas, VA woke me up claiming to be the USPTO and insisting I owed a one-time "declaration fee". Half asleep, I fell for it, then realized it was a scam and got the money back via a credit card dispute. Learn from me: if you ever file a trademark, use a forwarding service, and actually read the USPTO's [warning about misleading notices](https://www.uspto.gov/trademarks/protect/caution-misleading-notices).

![Official USPTO warning email about trademark scammers](uspto-scam-warning.png "The warning email the USPTO sent me the night I filed, which I somehow missed before answering the phone the next morning.")
{.post-img-border}

After that, the project sat untouched for a few months while I got distracted by other things. Then in July, the USPTO approved the trademark for publication. Once the Notice of Allowance arrived, I'd have six months to ship an iOS app or start paying extension fees. That was enough motivation to come back.

![Official USPTO Notice of Allowance for WINGDEX](uspto-notice-of-allowance.png "The Notice of Allowance starting the six-month clock to ship an iOS app.")
{.post-img-border}

## Cooking an ML model at home

A quiet web app calling GPT for a few users was manageable, but putting WingDex on the App Store brought back the worry of waking up to a surprise OpenAI bill. To eliminate that risk and make the app work offline, bird ID had to move onto the client device.

I looked for an existing open-source model I could drop in and found MIT-licensed [BioCLIP-2](https://huggingface.co/imageomics/bioclip-2), trained on 200 million photos of living things and the strongest open bird model available at the time. On a quick sanity check with my own photos, BioCLIP-2 beat GPT on both top-1 (87% vs 83%) and top-5 (96% vs 87%) accuracy, running completely offline for free. Done, right?

Unfortunately - or fortunately, depending on how you look at it - no. BioCLIP-2 is 307 MB, which makes it impractical to ship in a browser or phone, and way past Cloudflare Workers' [25 MiB per-asset limit](https://developers.cloudflare.com/workers/platform/limits/#static-assets) for free and unlimited hosting.

So if I wanted BioCLIP-2's accuracy in a browser on Cloudflare's free tier, I had to do it myself.

> [!NOTE] Zero-shot CLIP and distillation
> Most image classifiers train on a fixed list of labels (like "cat", "dog", "robin") and can only predict classes from that list. [CLIP](https://openai.com/index/clip/) models work differently. They turn both photos and text descriptions into coordinates on the same 768-dimensional map, so a photo of a Little Egret lands next to the text *"Little Egret"*. At runtime, WingDex compares your photo against precomputed coordinates for every eBird species name via [zero-shot](https://en.wikipedia.org/wiki/Zero-shot_learning) matching, so it can identify birds it never saw during training.
>
> [Distillation](https://en.wikipedia.org/wiki/Knowledge_distillation) is a machine learning technique that shrinks a large CLIP model without losing that map. Instead of training a small model from scratch on bird labels, you run millions of bird photos through a large "teacher" model, BioCLIP-2, record where it places each photo, and train a smaller "student" model to land every photo in the same spot.

### Training data and recipe

I figured if my smaller model could beat BioCLIP-2's 86.4% top-1 score on [NABirds](https://dl.allaboutbirds.org/nabirds) (Cornell's ~48,500-photo bird benchmark, scored against all 11,167 global bird species), it would be good enough to ship. To prevent me from scope creeping.

For training data, I downloaded 2.64 million photos from [iNaturalist Open Dataset](https://github.com/inaturalist/inaturalist-open-data), packed into [WebDataset](https://github.com/webdataset/webdataset) shards.[^corpus] I capped each species at 500 photos so common backyard birds wouldn't drown out everything else, and required at least 50 photos per species to train on (rarer species still work at runtime through zero-shot text matching), resulting in 7,555 species. I also split training and validation by whole sighting instead of individual photo, since birders upload burst shots of the same bird and near-duplicates across the split would inflate validation scores.

I briefly looked into renting a cloud GPU, did the math on uploading 2.64 million photos at ~14 MB/s while paying by the minute, and decided homelabbing on the RTX 3080 inside my [media closet](/posts/media-closet/) PC (`tomahawk`) was more fun.[^ampere] Before kicking off multi-day jobs, I ran over a dozen smaller 500-species pilot experiments with [open_clip](https://github.com/mlfoundations/open_clip) to test learning rates, batch sizes, and augmentations (image crops). Surprisingly, aggressive random crops actually hurt accuracy[^crops], but light augmentations performed well and became the default for full-scale training.

[^crops]: Aggressive random crops hurt accuracy because the cached teacher vectors came from center crops and a tight random crop no longer matched what the teacher had seen. Surprising because Apple Research [found](https://arxiv.org/html/2311.17049) that strong augmentation helps for CLIP models in multi-epoch, small-dataset, or knowledge-distillation settings.

![Razer Tomahawk PC opened up showing the RTX 3080 inside](tomahawk-rtx3080.jpeg "Tomahawk opened up: the RTX 3080 that ran hot and loud in my media closet for most of the summer.")

### Two-stage distillation and fine-tuning

Distillation alone can't beat its teacher, since the student only learns to copy the teacher's outputs. And when the gap between a huge teacher and a tiny student is too wide, distilling straight across can lose accuracy, which is why [Teacher Assistant distillation](https://arxiv.org/abs/1902.03393) routes through an intermediate-sized model first. I took that idea one step further by [fine-tuning](https://en.wikipedia.org/wiki/Fine-tuning_(deep_learning)) the middle model on real bird labels:

1. `WingCLIP-0.1` (86.6M parameters): First, I distilled BioCLIP-2 into a [LAION-pretrained ViT-B/16 model](https://huggingface.co/laion/CLIP-ViT-B-16-laion2B-s34B-b88K) over 20 epochs (full passes through the dataset), reaching 81.8% on NABirds. Next, I fine-tuned it on ~151,000 held-out iNaturalist photos while keeping BioCLIP-2's text tower frozen. Blending the distilled and fine-tuned weights with [WiSE-FT](https://arxiv.org/abs/2109.01903) preserved its zero-shot ability and jumped accuracy to 89.9%, beating BioCLIP-2 by 3.5 points.
2. `WingCLIP-0.3` (38.7M parameters): Next, I distilled `WingCLIP-0.1` instead of BioCLIP-2 into [TinyCLIP-39M](https://huggingface.co/wkcn/TinyCLIP-ViT-39M-16-Text-19M-YFCC15M). Switching to the bird-tuned teacher was worth +5.65 points in pilot tests. TinyCLIP was a lucky find: it's MIT-licensed ([Apple's MobileCLIP](https://huggingface.co/apple/MobileCLIP2-S0)'s license didn't allow non-research use), matches our 512-dimensional output, and starts from pretrained CLIP weights. Full runs took about 30 GPU-hours on the 3080, on top of dozens of hours of earlier sweep runs. One last fine-tune on ~144,000 fresh photos and a WiSE-FT blend finished it off.

Compared to `WingCLIP-0.1`'s smooth 20-epoch curve, `WingCLIP-0.3` was nerve-wracking to watch. It wobbled early, stalled around epoch 9, and then picked up again late. It was still climbing at epoch 25 when the learning-rate schedule ended, so a longer 35-epoch run should get even better. But it had already cleared the shipping bar, so no more scope creeping! 🛳️

<div class="post-img-pair">

![WingCLIP-0.1 training curve over 20 epochs](training-wingclip-01.png "WingCLIP-0.1: smooth convergence over 20 epochs.")

![Animated training curve of WingCLIP-0.3 over 25 epochs on TinyCLIP-39M showing early wobbles and late acceleration](training-wingclip-03.gif "WingCLIP-0.3: ~30 GPU-hours, wobbly early on, and still climbing at epoch 25.")

</div>

### Benchmarks

I benchmarked on [NABirds](https://dl.allaboutbirds.org/nabirds) rather than a Kaggle set like Birds 525 because NABirds is curated from real field photography by the Cornell Lab of Ornithology and stays completely separate from my iNaturalist training set. Instead of restricting models to NABirds's 401 North American species (a huge hint the app never gets in the wild), I scored every open-vocabulary model against the full 11,167-species eBird global taxonomy.[^nabirds-401]

Even stopped kind of prematurely,[^grown] `WingCLIP-0.3` reached 86.8% on NABirds, narrowly beating BioCLIP-2's 86.3% at 7.9× fewer parameters. BioCLIP-2 has to know every plant, insect, fish, and mammal on Earth, while `WingCLIP-0.3` only cares about birds, so that wasn't too crazy. Once adjusted with a [spatiotemporal prior](#reranking-by-location-and-season) (location and month), the 39M model even matches the much larger 632M BioCLIP 2.5.

![NABirds clustered Top-1 and Top-5 accuracy across global bird species: EVA-02 iNat21 94.6% / 99.4%, BioCLIP 2.5 90.3% / 98.1%, WingCLIP-0.1 89.9% / 97.9%, WingCLIP-0.3 86.8% (+3.4 to 90.3%) / 97.0% (+1.4 to 98.3%), BioCLIP-2 86.3% / 97.2%, BioCLIP iNat 75.9% / 89.7%, BioCLIP 70.2% / 90.2%](benchmark-accuracy.svg "NABirds Top-1 and Top-5 accuracy across open-weight models (dashed bars mark EVA-02's fixed 10k supervised head; hatched bars add WingDex's spatiotemporal prior).")

One caveat on these charts: they only cover open-weight models I could run through the same NABirds harness. Proprietary models like Cornell's Merlin (trained on private eBird and Macaulay Library data) and iNaturalist's production CV model aren't open-weight, so I couldn't benchmark them; Merlin is still the gold standard for bird ID, but I would really love to see its benchmarks. Also worth noting that [EVA-02 iNat21](https://huggingface.co/timm/eva02_large_patch14_clip_336.merged2b_ft_inat21) isn't a zero-shot CLIP model at all. It uses a fixed 10,000-class supervised head trained on iNaturalist 2021 across all living things, which covers only 384 of the 401 NABirds species (17 renamed ones had to be excluded) and can only pick from its fixed training classes rather than all 11,167 global birds. Its 94.6% is measured over all 10,000 classes (restricting it to just those 384 columns pushes it to 97.1%), so it's answering a different question than the open-vocabulary models.

![NABirds top-1 accuracy vs inference speed, bubble size proportional to parameter count: WingCLIP-0.3 at 86.8% and 1.34 ms (39M), WingCLIP-0.1 at 89.9% and 2.69 ms (87M), BioCLIP-2 at 86.3% and 11.1 ms (304M), BioCLIP 2.5 at 90.3% and 23.6 ms (632M), and EVA-02 iNat21 at 94.6% and 32.9 ms (314M, fixed 10k head)](benchmark-speed.svg "Accuracy vs. inference speed on NABirds (bubble area = parameter count; dashed circle marks EVA-02's fixed 10k supervised head).")

The open weights are up on Hugging Face at [johnlian/WingCLIP-0.3](https://huggingface.co/johnlian/WingCLIP-0.3) under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/), with full training notes in the [model card](https://github.com/jlian/wingdex/blob/main/ml/README.md). Both the weights and WingDex itself are 100% non-commercial, in line with iNaturalist's dataset terms. As far as I can tell, it may be the strongest open-weight bird-ID model available at this size. 🤔

### Client-side inference, even in a browser

Getting the model to run fast in a browser, on iOS, and within Cloudflare's free tier took a few more tricks:

- [Quantization](https://huggingface.co/docs/optimum/concept_guides/quantization) shrinks a model by storing each weight as a smaller number, using 8-bit integers (`int8`) instead of 32-bit floats to cut size by 4×. Testing the real [ONNX](https://onnx.ai/) export showed `int8` held right at 86.8% accuracy, whereas pushing down to 4-bit dropped below BioCLIP-2 (84.6%) and 3-bit or 2-bit collapsed to 0%.
- Cloudflare Workers caps individual static files at 25 MiB, and even at `int8` the visual encoder alone is 37.72 MiB. Using ONNX's external-data format, I split the visual model into two files: a 13.72 MiB graph and a 24.00 MiB weights file. The text tower doesn't need to run on device at all; its precomputed species matrix ships as a separate 8.1 MiB file alongside the location prior. Altogether, the web app downloads about 56 MiB once and caches it locally, while iOS bundles everything inside the app.
- On iOS the model runs on [Core ML](https://developer.apple.com/documentation/coreml). In the browser, [WebAssembly](https://webassembly.org/) beat [WebGPU](https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API) at 318 ms per photo vs 516 ms, and skipped WebGPU's 1.75 s startup delay and 25.58 MiB runtime bundle. Both platforms share the same weights, preprocessing, and parity tests.[^cropbug] Downscaling large JPEGs during browser decode also cut 27 test photos from 1.3 GB of pixels down to 99 MB so mobile Safari wouldn't run out of memory.

Deleting the frontier LLM bird ID path in August was a huge relief. I ripped out the [Turnstile](https://www.cloudflare.com/application-services/products/turnstile/) checks, [Cloudflare AI Gateway](https://developers.cloudflare.com/ai-gateway/) plumbing, and mandatory sign-up gate: anyone could open the site and identify birds immediately with no account, and photos never leave their device.

![On-device WingDex architecture: WingCLIP-0.3, species matrix with bird/not-bird probe, and iNaturalist prior run offline on device; Cloudflare serves cached static model assets, optional D1 sync, and R2 PMTiles spot names](arch-ondevice.svg)

### Inside WingCLIP

I had GPT-6.3 Astra make this ✨interactive✨ visualization from a run of `WingCLIP-0.3` on one of my egret photos.

{{< wingclip-network >}}

From left to right:

- WingCLIP is a [vision transformer (ViT)](https://en.wikipedia.org/wiki/Vision_transformer). It splits the 224 × 224 RGB crop into a 14 × 14 grid of 16 × 16 pixel *patches*. Each of 512 learned filters produces one feature per patch.
- The X-ray view adds up the light from overlapping activations. A feature glows brighter the further it is from its median across the 196 patches. Clicking a block opens a mosaic with all 512 values for each patch laid out in a 32 × 16 grid.
- Each of the 12 transformer blocks updates those features using [self-attention](https://en.wikipedia.org/wiki/Attention_(machine_learning)). The teal cables connect the selected patch to the four other patches it attends to most in each block.
- The small squares along the top track the *class token*, which accumulates information about the whole image. The gold cables show how much attention it pays to the selected patch. For example, the egret's eye (D6) gets 4.23% in block 10. Both sets of cables use the average across eight attention heads.
- The two narrow blocks on the right show the normalized 512-dimensional class token and its projection into BioCLIP-2's 768-dimensional text embedding space. Values near zero are purple. The largest magnitudes are yellow. Clicking either block unfolds it into 8 × 8 tiles, with bars above and below zero showing the sign.
- The last column shows the similarity scores against the precomputed text embeddings for 10,994 species. Clicking it spreads the dots out by score. Chinese Egret came first and Little Egret fourth.

For this specific photo, WingCLIP actually got the wrong top-1 (but did get the right top-5) because it confused the Chinese Egret with the Little Egret, which can look very similar in a single photo. The two best clues were still sitting in the photo's EXIF data: the location and the month, which would have helped rerank the candidates correctly.

[^corpus]: Excluding ShareAlike photos, crediting all 62,423 photographers, and keeping the weights CC BY-NC 4.0 to match iNaturalist's non-commercial terms.

[^ampere]: Consumer Ampere GPUs like the RTX 3080 have NVIDIA's FP16 Tensor Core throughput with FP32 accumulation capped at half speed compared to datacenter/workstation Ampere silicon, which made 30-to-40-hour runs inside a cramped small-form-factor case even slower.

[^grown]: ML models really are grown, not built. Even after running smaller pilot sweeps, you never know for sure ahead of time whether a full multi-day run will converge right on schedule. Hyperparameters picked on a 500-species pilot don't always scale cleanly to a 10× longer run on a smaller backbone, and `WingCLIP-0.3` slowed down mid-run before unexpectedly accelerating again near the end.

[^nabirds-401]: NABirds splits some species by sex, age, and plumage into 555 visual categories (404 base common names, or 401 species in WingDex's eBird taxonomy). On the same 48,527 NABirds images restricted to just those 401 species, Top-1 jumps sharply across the board: BioCLIP 2.5 reaches 97.6%, `WingCLIP-0.1` 95.7%, BioCLIP-2 95.5%, and `WingCLIP-0.3` 94.3%. That gap between 401-way and 11,167-way is why stating the label space matters so much.

[^cropbug]: Even with parity tests, one preprocessing bug slipped past for weeks: TinyCLIP was trained on 248px resize then 224px center crop, while WingDex was resizing straight to 224px. Every parity test agreed because both the app and tests shared the same wrong transform. Fixing one constant (`CLIP_RESIZE = 248`) changed the top answer on 4.8% of photos.

## Reranking by location and season

Plenty of birds on different continents look nearly identical in a single photo, especially distant, backlit shots or the dreaded [little brown birds](https://en.wikipedia.org/wiki/Little_brown_bird). Knowing the *where* and *when* of a picture makes it way easier to narrow down the possibilities. Even before adding geography, WingCLIP's ~97% Top-5 accuracy was much higher than its ~87% Top-1: the right bird was almost always on the short list, just occasionally sitting at #2 or #3 behind an overseas lookalike.

Back when GPT was running bird ID, I passed each photo's GPS coordinates and month straight into the prompt and asked it to treat them as strong priors.[^gpt-prompt] That helped, yet GPT still ignored geography sometimes and suggested birds like a Western Cattle Egret in Taiwan. To compensate, I turned [BirdLife International's](https://datazone.birdlife.org/) global range maps into 260 MiB of grid-cell blobs (681,023 cells) in [Cloudflare R2](https://developers.cloudflare.com/r2/)[^taxonomies] and multiplied candidate scores by hand-tuned tiers (`1.0x` present, `0.6x` wrong season, `0.35x` out of range). Moving on-device meant I couldn't ship a 260 MiB server-side grid. Fortunately, iNaturalist's open dataset has 157 million geotagged, dated research-grade observations, and those packed down into one ~22 MiB offline file.

Instead of hand-tuned range multipliers, I switched to a [Bayesian inference](https://en.wikipedia.org/wiki/Bayesian_inference)-style score in log space. In Bayes' theorem, you update your belief about a species by multiplying how well the photo matches it (the likelihood) by how likely that species is to occur at that place and time of year in the first place (the *spatiotemporal prior*). Take the logarithm of both sides and multiplying probabilities becomes adding two terms:

<div class="post-math">
<math display="block" xmlns="http://www.w3.org/1998/Math/MathML">
  <mrow>
    <msub><mi>S</mi><mi>y</mi></msub>
    <mo>=</mo>
    <mfrac><msub><mi>v</mi><mi>y</mi></msub><mi>T</mi></mfrac>
    <mo>+</mo>
    <mrow>
      <mi>β</mi>
      <mspace width="0.16em"/>
      <mi>log</mi>
      <mrow>
        <mo>(</mo>
        <mrow>
          <mi>P</mi>
          <mrow>
            <mo>(</mo><mi>y</mi><mo>∣</mo><mi>c</mi><mo>,</mo><mi>m</mi><mo>)</mo>
          </mrow>
        </mrow>
        <mo>)</mo>
      </mrow>
    </mrow>
  </mrow>
</math>
</div>

Here, *v<sub>y</sub>* is the photo's visual similarity to species *y*, *P*(*y* | *c*, *m*) is how often species *y* shows up on iNaturalist in 27 km grid cell *c* during month *m*, and *T* and *β* are fitted constants that balance visual evidence against geography:

![Bayesian log-space reranking: left panel shows the beta log(P) curve flattening for common birds and plunging to -5.9 when absent; right panel shows the v/T vs beta log(P) tug-of-war](bayes-rerank.svg)

Because log(*P*) flattens out for common birds and plunges near zero, small abundance differences barely shift common species while absent lookalikes drop off, unless a sharp photo's visual score (*v<sub>y</sub>*/*T*) is strong enough to overcome the penalty.

Tracking the month turned out to matter almost as much as tracking location, because bird populations shift dramatically across the year: migratory species breed along the coast in summer and barely appear in winter. Adding seasonality alone bought over a full point of accuracy on top of static location, lifting `WingCLIP-0.3` to the hatched score in the benchmark chart above.[^nabirds-geo]

Testing each geographic data source side by side made the choice easy:

| Geographic signal | Top-1 lift | Shipped? |
|---|---:|---|
| iNaturalist location + month *(on NABirds)* | **+3.4 pts** | Yes |
| BirdLife range maps *(added on top of iNat)* | +0.3 pts | No (deleted) |
| eBird / GBIF counts *(fitted on top of iNat)* | 0.0 pts | No |
| eBird / GBIF counts *(summed naively)* | −1.4 pts | No |
{.post-table-left}

I was honestly surprised by how little BirdLife helped once iNaturalist counts were in place, since BirdLife's maps are expert-drawn and completely independent of iNaturalist. The catch is that range maps are flat presence-or-absence polygons: they mark an entire region as "present" whether a species shows up on half of all walks or only a few times a year, and their coarse seasonal labels (resident, breeding, non-breeding) miss month-by-month migration peaks. iNaturalist sighting counts give real monthly probabilities, so BirdLife's 260 MiB of polygons were no longer worth including.

### Back to the egret

I took [that egret photo](#wingclip) in January at Wuyuan Bay in Xiamen.[^xiamen] Here's the same photo with location off versus on:

<div class="post-img-pair">

![WingDex with location off on my Xiamen Little Egret: Chinese Egret 56%, Little Egret 4th at 3%](egret-location-off.png "Location off: Chinese Egret 56%, Little Egret 4th at 3%.")

![WingDex with location on at Wuyuan Bay: Little Egret #1 at 97%](egret-location-on.png "Location on (五缘湾): Little Egret #1 at 97%.")

</div>

WingCLIP produces the exact same visual scores either way; WingDex reranks the top 25 matches using January sightings in Xiamen, moving Little Egret from fourth to first.

[^gpt-prompt]: The prompt appended `Context: GPS coordinates: 47.6560, -122.2900. Month: May.` to the image request, paired with system instructions saying `"GPS and month are strong priors, but visible morphology is authoritative. Only suggest species expected at that location/time; account for regional splits and seasonal plumage."`

[^nabirds-geo]: NABirds itself doesn't include original GPS, so those 24,615 coordinates come from [Mac Aodha et al.'s geo-prior release](https://github.com/macaodha/geo_prior), which pairs each photo with a real eBird sighting of the same species. Because that synthetic location is guaranteed to fall inside the species' range, +3.4 is an upper bound on NABirds, though real-world global birding across all ~11,000 species (beyond North America's 401 NABirds species) often sees even bigger gains.

[^taxonomies]: I assumed Latin scientific names meant there was one universal bird list, until ~1,183 of BirdLife's maps failed to match my eBird-based species list, including a Fork-tailed Sunbird I photographed in Zhangzhou. Different checklists split and lump populations differently, so I had to build a crosswalk through [AviList](https://www.avilist.org/) to recover 223 of them.

[^xiamen]: The Little Egret is literally Xiamen's city bird, and the city's nickname is 鹭岛 ("Egret Island"). BTW Xiamen is my hometown ❤️

## A reverse geocoder service, but just for birding

I wanted my checklist to say "Wuyuan Bay" instead of a pair of GPS coordinates. Looking up that place name was the last step still relying on a third-party API.

I was originally using [Geoapify](https://www.geoapify.com/)'s free tier, which actually worked pretty well and even supported filtering to parks and natural areas. Still, it was a metered external API sitting on a critical path: without reverse geocoding, outings fall back to raw coordinates. Trying nearest-point lookups over [Wikidata](https://www.wikidata.org/) got closer to self-hosting, but broke down inside big parks: standing inside Seattle's Discovery Park returned "Kiwanis Ravine", a tiny feature inside the park.

![WingDex reverse geocoder: Client sends GPS to Cloudflare Worker, which uses an in-memory PMTiles directory cache to fetch one byte-range vector tile from R2, runs point-in-polygon ranking, and returns Union Bay Natural Area in 18 ms](geocoder-pipeline.svg "Turning GPS coordinates into a park name in ~18 ms with one byte-range read from R2.")

To own that piece completely, I filtered [OpenStreetMap](https://www.openstreetmap.org/)'s parks, reserves, lakes, marshes, and islets into a 1.53 GiB [PMTiles](https://docs.protomaps.com/pmtiles/) archive on R2. Each tile carries two layers: one for place features, and one for the ISO region codes needed by eBird export.

![Vector tile covering Seattle's Discovery Park, South Beach, and Lake Washington Ship Canal with 234 polygons](pmtile-discovery-park.png "One 20.7 KB vector tile covering Seattle's Discovery Park, South Beach, and the Ship Canal (234 polygons ready for point-in-polygon lookup).")

Deciding which OpenStreetMap features to include took a lot of trial and error. Every extra tag category bloats the R2 archive, and rebuilding the whole planet tileset takes over 90 minutes on my PC, so every experiment with adding or dropping tags meant waiting an hour and a half just to test it. Cut too aggressively, though, and rural birding spots come back nameless.

Ranking those features was even trickier, because standard geocoders assume you're a tourist looking for a street address or landmark rather than someone standing in a marsh. I included OpenStreetMap's `tourism` tag to catch places like zoos and viewpoints (otherwise Taipei Zoo came back nameless), which also dragged in hotels and museums. Under standard rankings across 20,000 iNaturalist coordinates, hotels alone won ~5% of lookups, museums pulled three Union Bay Natural Area photos to the Henry Art Gallery over a kilometer away, and the Seattle Aquarium beat Waterfront Park for gulls photographed out on the water. Nobody wants their morning bird walk logged under "Holiday Inn" or "Henry Art Gallery".

Splitting `tourism` into sub-categories, demoting hotels and indoor landmarks below parks and water, and only letting zoos and aquariums win when you're actually inside them (plus keeping tiny creeks like Ravenna Creek from beating Union Bay Natural Area) turned into a rabbit hole of its own, so I'll save that for a separate post.

## Bug bash

Before submitting the iOS app to the App Store, I organized a bug bash to avoid getting rejected by reviewers. They immediately broke WingDex in ways my clean bird benchmarks never tested.

### Dogs are sometimes owls

Normal people don't have hundreds of GPS-tagged bird photos sitting on their phones, so beta testers immediately fed WingDex whatever was in their camera roll. Mostly dogs.

Because every label in the classifier is a bird, a dog just gets matched to whichever bird looks least wrong. My wife filed [Dogs are sometimes owls](https://github.com/jlian/wingdex/issues/387):

![WingDex identifying a dog photo as an American Barn Owl at 24% next to a Barn Owl reference photo](dog-american-barn-owl.png "One of eight dogs WingDex classified as an owl.")
{.post-img-narrow}

Forward-facing eyes on a flat-ish face, I guess? No simple confidence threshold on species scores could block non-birds without rejecting way too many real birds. Instead, I trained a tiny binary classifier on WingCLIP's embeddings using 10,000 non-bird wildlife photos (squirrels, frogs, and similar) plus [Imagenette](https://github.com/fastai/imagenette). Then I appended its weights to the species matrix as one extra row:

![1x768 photo vector multiplied by the 10,995x768 species matrix with an appended Bird / Not-Bird row](bird-probe.svg)

That extra row acts as a small "none of the above" check inside the exact same matrix multiply,[^matmul] with no second model to download. It's tuned to wrongly reject only about 1 in 200 real birds, which leaves a few dogs disguised as Barn Owls.

[^matmul]: Inference already multiplies your `1 × 768` photo vector against a `10,994 × 768` matrix of species embeddings. Appending one more row (`10,995`) costs less than 1 KB on disk and adds ~0.009% extra arithmetic, making the bird/not-bird check effectively free compared to loading and running a separate neural network.

### Extinct birds, hybrids, and eBird quirks

Full eBird CSV compatibility brought its own surprises. eBird keeps extinct species in its taxonomy for historical records. As a result, one test entry logged a confirmed sighting of a Paradise Parrot (extinct since 1927) at Taipei Zoo, politely badged "Rarely seen here":

![WingDex species page for the Paradise Parrot, extinct since 1927, showing a confirmed sighting at Taipei Zoo badged "Rarely seen here"](paradise-parrot-taipei-zoo.png "Extinct since 1927, yet only 'Rarely seen here.' And yes I was repro'ing the bug while at the gym.")
{.post-img-narrow}

On top of the 173 extinct species I stripped from the classifier, eBird's taxonomy also includes nearly 6,900 non-species entries like slash-separated lookalikes (`Greater/Lesser Scaup`), hybrids (`Anser indicus x caerulescens`), and domestic forms. WingCLIP will never output those, yet real eBird checklists include them. To import and re-export checklists without mangling scientific names, I switched observations to key on eBird species codes, backed by a lazy-loaded sidecar for non-classifier taxa.

### WingDex catches my own misidentification

One of my favorite moments was watching the app correct me. A while back, I photographed what I thought was a female Lesser Scaup at Union Bay and uploaded it to Wikimedia Commons under that name. I used it on WingDex's landing page and put it in the test fixtures, where GPT had called it a Mallard. WingDex today called it a Ring-necked Duck at 99%. Side-by-side with the reference photo (peaked crown, white eye-ring, pale band on the bill), it's clearly right:

![My Union Bay photo next to a female Ring-necked Duck reference; WingDex scores it Ring-necked Duck at 99%](scaup-is-a-ring-necked-duck.png "WingDex correcting my own Wikimedia Commons upload. I still need to submit the rename request.")
{.post-img-narrow}

If this ID looks off to you, please [let me know](/about/#contact).

## Fulfilling my USPTO Statement of Use

[WingDex iOS 1.0 went live on the App Store in September](https://apps.apple.com/app/id6760330119).

![WingDex running on iOS](wingdex-on-app-store.mp4 "WingDex on the App Store.")
{.post-img-narrow}

Putting it all together, here's what WingDex ended up with:

- **On-device ID and offline-first:** Identifies batches locally with `WingCLIP-0.3` and the iNaturalist location/month prior, with zero per-photo server costs.
- **Built for real camera folders:** Auto-clusters photos into outings by EXIF time and GPS, names spots via the OSM PMTiles reverse geocoder, decodes embedded JPEG previews from TIFF-based RAW files in the browser (plus native RAW on iOS), and imports/exports eBird CSVs.
- **No photo uploads:** Photos are never uploaded or stored anywhere (only a fingerprint hash for duplicate detection, using Wikimedia Commons for species reference imagery), keeping storage costs at $0.
- **Free and non-commercial:** Anonymous mode works immediately, sign-in is passkeys-only or OAuth (no passwords, no emails), and WingDex is 100% non-commercial with nothing paywalled.

![WingDex demo identifying birds from a batch of photos](wingdex-demo.mp4 "WingDex in action, identifying birds from a batch of photos including from Montrose Point that day. Not sped up.")
{.post-img-narrow controls="true"}

Two days after launching on the App Store, I filed the USPTO Statement of Use with the live App Store listing as the specimen:

![USPTO email receipt titled "Received Your Allegation of Use" for WINGDEX](uspto-allegation-of-use.png "You gotta love that the USPTO calls it an 'Allegation of Use.'")
{.post-img-border}

This was obviously way more engineering than identifying a few hundred bird photos called for, and it definitely didn't save me any time over tapping through Merlin. Still, I'm happy with how the whole thing turned out, and maybe the real treasure was the fun we had along the way.

Huge thanks to the open data and open models this stands on: [iNaturalist](https://www.inaturalist.org/) and the 62,423 photographers whose photos trained the model, Wikipedia and Wikimedia Commons, [BioCLIP](https://imageomics.github.io/bioclip-2/) and Imageomics, [NABirds](https://dl.allaboutbirds.org/nabirds) and the Cornell Lab, [BirdLife International](https://datazone.birdlife.org/), OpenStreetMap, [AviList](https://www.avilist.org/), and eBird.

I know there are [dozens of us](https://knowyourmeme.com/photos/1645190-arrested-development) reverse birders out there. So if you also come home from trips with a folder full of unidentified birds, give WingDex™ a try, and please [send me **any** feedback, good or bad](/about/#contact).

> [!NOTE] Discuss on
> [Hacker News ↗](https://news.ycombinator.com/item?id=50923654)