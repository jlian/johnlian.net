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
description: "Overbuilding a birding app with a homemade vision model, a reverse geocoder that only knows birding spots, and a USPTO Statement of Use."
---

About a year ago, I was taking bird photos at sunrise at [Montrose Point Bird Sanctuary](https://en.wikipedia.org/wiki/Montrose_Point_Bird_Sanctuary) in Chicago when a guy with a big lens asked if I'd seen anything cool. I told him:

> I just take the pictures and figure it out later, so I have no idea what I've seen.

He responded:

> Me too. You know it's called *reverse birding*, right? Normally people go out with an idea of what birds they want to see and then check them off, but what we do is the opposite, like we do the checklist *after* getting the pictures. So that makes it *reverse*.

He said it with so much confidence that I assumed it was an established term.

![Apple Photos search for "birds", showing hundreds of bird photos](photos-birds-grid.png "My photo library after a few birding trips.")

When I got home, remembering what he'd told me, I looked up whether there were any "reverse birding" apps, only to find out nobody actually uses the term. The closest match was an old blog post calling it ["shoot first, ask questions later" birding](https://www.shorebirder.com/2012/02/shoot-first-ask-questions-later.html), and the standard advice was basically "start [eBird](https://ebird.org/) checklists while shooting, attach photos later." [Merlin](https://merlin.allaboutbirds.org/) is great (and has gotten even smoother since then), but it's phone-only and built around identifying one bird at a time. Transferring camera photos to my phone and tapping through them one by one got old fast. I started wondering why there wasn't a streamlined way to dump a batch of photos on desktop or mobile and update a life list in one pass.

## A spark?

A few months later, a coworker mentioned [GitHub Spark](https://githubnext.com/projects/github-spark/) (now [retired](https://blog.github.com/changelog/2026-08-04-upcoming-deprecation-of-github-spark-on-github-com/) 🪦), which promised to build a full-stack web app from a prompt:

![GitHub Spark promotional image from early 2026](github-spark-promo.png "GitHub Spark's pitch in early 2026.")

I figured I had a hyper-specific problem nothing on the market served well, so maybe I could just prompt a bespoke batch bird-ID app into existence. In early 2026, it turned out not to be quite that simple:

![GitHub commit log showing repeated Spark prompts trying to get cropping and bird ID working](spark-commits.png "Spark commits each prompt as a git commit message, so the repo history starts with me pleading with it.")

Spark was good enough to prove the workflow, but within hours I began remoting into the underlying Codespace, and switched to regular coding agents to build the app properly. About a week later I migrated the whole app off Spark onto [Cloudflare Pages](https://developers.cloudflare.com/pages/) and [D1](https://developers.cloudflare.com/d1/) (and later [Workers](https://developers.cloudflare.com/workers/)),[^cloudflare] and [wingdex.app](https://wingdex.app) was live.

![System architecture in May 2026: client sends photos and GPS to Cloudflare Worker, backed by D1 and R2 BirdLife range maps, calling OpenAI and Geoapify](arch-may2026.svg)

Featuring:

- **Automatic outing detection:** Drop a batch of photos in, and the app reads each photo's [EXIF](https://en.wikipedia.org/wiki/Exif) timestamp and GPS coordinates to cluster them into **outings** (a single birding walk or trip stop, like "Montrose Point" or "Union Bay").
- **eBird taxonomy:** Every species is grounded in eBird's taxonomy so life lists and checklists import and export cleanly as eBird CSVs.
- **LLM identification:** Each photo went to OpenAI (`gpt-4.1-mini`, escalating to `gpt-5-mini` when unsure) along with its latitude, longitude, and month, returning structured JSON candidates, a crop box, and plumage notes ([xkcd 1425](https://xkcd.com/1425/) has aged well).

Using a frontier LLM for bird ID was kind of ridiculous in hindsight. I had no real sense of how accurate it was (it occasionally ignored geography and suggested things like a Western Cattle Egret in Taiwan), and each photo took ~5 seconds. I was also footing the ~$0.003-per-photo API bill myself so anyone could sign up and use it for free. That was fine while volume stayed tiny and nobody turned my site into a free OpenAI proxy, though it also meant the app couldn't work offline.

[^cloudflare]: Moving to Cloudflare was partly a lesson from my [HDMI-CEC post](/posts/hdmi-cec/) hitting Hacker News, which pushed this site's old host into paid usage. Designing around Cloudflare's free tier meant a surprise traffic spike wouldn't turn into a surprise bill, except paying OpenAI per photo broke that rule.

## Trademark as a forcing function

I had originally called the app "Bird-Dex", realized there were already a dozen BirdDex variants out there, and felt pretty pleased with myself when I landed on **WingDex**. I briefly asked ChatGPT for a Windex-inspired logo and got about what you'd expect:

![Four Windex-style WingDex logos generated by ChatGPT, complete with sparkling blue ovals and birds](windex-logos.png "ChatGPT's take on a Windex-inspired birding logo. Discarded.")
{.post-img-medium}

I abandoned the cleaning-product aesthetic immediately and ended up drawing a clean green bird icon and custom [SF Symbols](https://developer.apple.com/sf-symbols/) myself in [Inkscape](https://inkscape.org/):

![WingDex icon and SF Symbol variants in Inkscape](inkscape-wingdex-icon.png "Iterating on the WingDex icon and SF Symbols in Inkscape.")

However, my wife pointed out that there was already [a butterfly-identifier app called WingDex](https://en.wikipedia.org/wiki/Is_this_a_pigeon%3F) on the App Store, made by a developer who had cranked out dozens of generic `*Dex` apps (it has since disappeared). Since I didn't want to rename again, I decided the simplest fix was to file a US trademark: the live web app as "in use", and a not-yet-built iOS app as ["intent to use"](https://www.uspto.gov/trademarks/apply/intent-use-itu-applications).

It turns out USPTO filings are public and get scraped within hours. The next morning, a call from Manassas, VA woke me up claiming to be the USPTO and insisting I owed a one-time "declaration fee". Half asleep, I fell for it, then realized it was a scam and got the money back via a credit card dispute. Learn from me: if you ever file a trademark, use a forwarding service, and actually read the USPTO's [warning about misleading notices](https://www.uspto.gov/trademarks/protect/caution-misleading-notices).

![Official USPTO warning email about trademark scammers](uspto-scam-warning.png "The warning email the USPTO sent me the night I filed, which I somehow missed before answering the phone the next morning.")

After that, the project sat untouched for a few months while I got distracted by other things. Then in July the USPTO approved the trademark for publication, which meant once the Notice of Allowance arrived I'd have six months to ship an actual iOS app or start paying extension fees. That was enough motivation to come back.

![Official USPTO Notice of Allowance for WINGDEX](uspto-notice-of-allowance.png "The Notice of Allowance starting the six-month clock to ship an iOS app.")

## Cooking an ML model at home

A quiet web app calling GPT for a few users was manageable, but putting WingDex on the App Store brought back the worry of waking up to a surprise OpenAI bill. To eliminate that risk (and make the app work offline), bird ID had to move onto the client device.

I looked for an existing open-source model I could drop in and found MIT-licensed [BioCLIP-2](https://huggingface.co/imageomics/bioclip-2), trained on 200 million photos of living things and widely regarded as state-of-the-art for bird identification. On a quick sanity check with my own photos, BioCLIP-2 beat GPT on both top-1 (87% vs 83%) and top-5 (96% vs 87%), running completely offline for free. Done, right?

Unfortunately (or fortunately, depending on how you look at it), no. BioCLIP-2 is 307 MB, which makes it impractical to ship in a browser or phone, and way past Cloudflare Workers' [25 MiB per-asset limit](https://developers.cloudflare.com/workers/platform/limits/#static-assets) for free and unlimited hosting.

So if I wanted BioCLIP-2's accuracy in a browser on Cloudflare's free tier, I had to shrink it myself.

> [!NOTE] How distillation and zero-shot CLIP work
> Most image classifiers are trained on a fixed list of labels (like "cat", "dog", "robin") and can only predict categories from that list. **[CLIP](https://openai.com/index/clip/)** models work differently: they turn both photos and text descriptions into coordinates on the same 768-dimensional map, so a photo of a Little Egret lands right next to the text *"Little Egret"*. At runtime, WingDex compares your photo's coordinates against precomputed coordinates for all 10,994 eBird species names (**[zero-shot](https://en.wikipedia.org/wiki/Zero-shot_learning)** matching), which means it can recognize birds it never saw during training.
>
> **[Knowledge distillation](https://en.wikipedia.org/wiki/Knowledge_distillation)** shrinks a giant CLIP model without losing that map. Instead of training a small model from scratch on bird labels, you run millions of bird photos through the giant "teacher" (BioCLIP-2), record where it places each photo on the map, and train a much smaller "student" model to land every photo in the exact same spot.

I trained on 2.5 million open-licensed [iNaturalist](https://www.inaturalist.org/pages/developers) photos covering 7,555 species[^corpus] using the RTX 3080 inside my [media closet](/posts/media-closet/) PC (`tomahawk`).[^ampere] I briefly looked into renting a cloud GPU, did the math on uploading 2.5 million photos at ~14 MB/s while paying by the minute, and just let the 3080 sweat all summer instead. My first training loop crawled at ~40 images/sec reading loose files over a network share (SMB). Switching to [open_clip](https://github.com/mlfoundations/open_clip) and packing the dataset into 251 [WebDataset](https://github.com/webdataset/webdataset) shards bumped it to ~720 images/sec. Even then, getting the recipe right took over a dozen 500-species pilot sweeps (testing learning rates, weight decay, augmentations, and teachers), followed by multiple 30-to-40-hour full-corpus runs. My media closet ran hot and loud for most of the summer.

![Razer Tomahawk PC opened up showing the RTX 3080 inside](tomahawk-rtx3080.jpeg "Tomahawk opened up: the RTX 3080 that ran through most of the summer in my media closet.")

I distilled in two stages. First, I trained an intermediate 86.6M model (`WingCLIP-0.1`) from BioCLIP-2, then fine-tuned it on real iNaturalist species labels with a [WiSE-FT](https://arxiv.org/abs/2109.01903) weight blend so it wouldn't forget zero-shot species. Next, I distilled that model down into [TinyCLIP-39M](https://huggingface.co/timm/vit_medium_patch16_clip_224.tinyclip_yfcc15m) and ran another round of fine-tuning and WiSE-FT blending to produce **`WingCLIP-0.3`**. Finding TinyCLIP-39M was a lifesaver: it was MIT-licensed ([Apple's MobileCLIP](https://github.com/apple/ml-mobileclip) was research-only), already the right size (38.7M parameters) with a matching 512-dimensional output, and initialized with strong generalist CLIP weights instead of starting from random noise.

<div class="post-img-pair">

![WingCLIP-0.1 training curve over 20 epochs](training-wingclip-01.png "WingCLIP-0.1: smooth convergence over 20 epochs.")

![WingCLIP-0.3 training curve over 25 epochs on TinyCLIP-39M](training-wingclip-03.png "WingCLIP-0.3: 30+ hours, wobbly early on, and still climbing at epoch 25.")

</div>

Because BioCLIP-2 has to recognize every plant, insect, fish, and mammal on Earth while mine was fine-tuned specifically for birds, `WingCLIP-0.3` beats BioCLIP-2 on [NABirds](https://dl.allaboutbirds.org/nabirds) (zero-shot across all 11,167 global species) at roughly an eighth of the size. Add the photo's location and month (hatched top, [covered below](#reranking-by-location-and-season)), and the 39M model matches the much larger BioCLIP 2.5:

![NABirds clustered Top-1 and Top-5 accuracy across 11,167 species: WingCLIP-0.3 reaches 90.3% top-1 (+3.4 with location/month) and 98.3% top-5 (+1.4)](benchmark-accuracy.svg "NABirds zero-shot Top-1 and Top-5 accuracy across 11,167 species (EVA02 uses a fixed 10k supervised head; hatched bars add WingDex's location and month prior).")

![NABirds top-1 accuracy vs inference speed, bubble size proportional to parameter count: WingCLIP-0.3 at 86.8% and 1.34 ms (39M) vs BioCLIP-2 at 86.3% and 11.1 ms (304M) and BioCLIP 2.5 at 90.3% and 23.6 ms (632M)](benchmark-speed.svg "Accuracy vs. inference speed on NABirds (bubble area = parameter count).")

The open weights are up on Hugging Face at [johnlian/WingCLIP-0.3](https://huggingface.co/johnlian/WingCLIP-0.3) under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) (both the weights and WingDex itself are 100% non-commercial, in line with iNaturalist's dataset terms). As far as I can tell, it may be the strongest open-weight bird-ID model available at this size 🤔.

Getting it to run cleanly in a browser, on iOS, and on Cloudflare's free tier took a few more tricks:

- **Quantization:** Testing the actual shipped [ONNX](https://onnx.ai/) file (PyTorch's simulated `int8` looked slightly rosier at 99.27% agreement with `fp32` vs 97.64% for real integer kernels) showed `fp16` was free and `int8` held accuracy (86.82% vs 86.91% `fp32`). Pushing further broke it: `int4` dropped below BioCLIP-2 (84.61%), and `int3` and `int2` collapsed to 0%.
- **Cloudflare's 25 MiB cap:** The `int8` visual tower comes out to 37.72 MiB, so it ships split into two files (a 13.72 MiB graph and a 24.00 MiB weights file), alongside the occurrence prior and text classifier. That's roughly 56 MiB compressed cached locally on first load in the browser, or bundled directly inside the iOS app.
- **Cross-platform runtime:** On iOS it runs on [Core ML](https://developer.apple.com/documentation/coreml); in the browser, [WebAssembly](https://webassembly.org/) beat [WebGPU](https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API) (318 ms per photo vs 516 ms, skipping WebGPU's 1.75 s startup and 25.58 MiB runtime). Both platforms share the exact same model, preprocessing, and a golden-vector parity suite.[^cropbug] Scaling JPEGs during browser decode also cut 27 test photos from 1,338 MB of pixels down to 99 MB.

Deleting the frontier LLM bird ID path in August was a huge relief. I ripped out the [Turnstile](https://www.cloudflare.com/application-services/products/turnstile/) checks, [Cloudflare AI Gateway](https://developers.cloudflare.com/ai-gateway/) plumbing, and mandatory sign-up gate: anyone could open the site and identify birds immediately with no account, and photos never leave their device.

![On-device WingDex architecture: WingCLIP-0.3, species matrix with bird/not-bird probe, and iNaturalist prior run offline on device; Cloudflare serves cached static model assets, optional D1 sync, and R2 PMTiles spot names](arch-ondevice.svg)

There was one big piece missing, though. Without GPT reading each photo's EXIF coordinates, the on-device model was suddenly blind to where in the world the bird was photographed.

[^corpus]: Excluding ShareAlike photos, crediting all 62,423 photographers, and keeping the weights CC BY-NC 4.0 to match iNaturalist's non-commercial terms. Validation splits are grouped by whole observation rather than individual photo, since photos from the same sighting look nearly identical.

[^ampere]: Consumer Ampere GPUs like the RTX 3080 have NVIDIA's FP16 Tensor Core throughput with FP32 accumulation capped at half speed compared to datacenter/workstation Ampere silicon, which made 30-to-40-hour runs inside a cramped small-form-factor case even slower.

[^cropbug]: Even with parity tests, one preprocessing bug slipped past for weeks: TinyCLIP was trained on 248px resize then 224px center crop, while WingDex was resizing straight to 224px. Every parity test agreed because both the app and tests shared the same wrong transform. Fixing one constant (`CLIP_RESIZE = 248`) changed the top answer on 4.8% of photos.

## Reranking by location and season

Across 11,167 bird species worldwide, plenty of birds on different continents look nearly identical in a single photo, especially distant or backlit shots. Knowing *where* and *when* you took the picture narrows 11,167 global species down to the few hundred actually around you. Even with a strong vision model, WingCLIP's top-5 accuracy (~97%) was much higher than top-1: the right bird was almost always on the list, just not always first.

Back in March, even GPT wasn't always reliable with location on its own, so I had rasterized [BirdLife International's](https://datazone.birdlife.org/) world range maps onto 681,023 grid cells in [Cloudflare R2](https://developers.cloudflare.com/r2/)[^taxonomies] and multiplied candidate scores by hand-tuned tiers (`1.0x` present, `0.6x` wrong season, `0.35x` out of range). Moving on-device meant I needed that location boost offline too, and it turned out iNaturalist's open dataset already has 157 million geotagged, dated research-grade observations.

Instead of hand-tuned range multipliers, I switched to a [Bayesian inference](https://en.wikipedia.org/wiki/Bayesian_inference)-style score in log space. In Bayes' theorem, you update your belief about a species by multiplying how well the photo matches it (the likelihood) by how likely that species is to occur there in the first place (the prior). Take the logarithm of both sides and multiplying probabilities becomes adding two terms:

<div class="post-math">
<math display="block" xmlns="http://www.w3.org/1998/Math/MathML">
  <mrow>
    <mtext>score</mtext>
    <mo>=</mo>
    <mfrac><mtext>sim</mtext><mi>T</mi></mfrac>
    <mo>+</mo>
    <mi>β</mi>
    <mo>·</mo>
    <mi>log</mi>
    <mo>&#x2061;</mo>
    <mi>P</mi>
    <mo>(</mo><mtext>species</mtext><mo>∣</mo><mtext>cell</mtext><mo>,</mo><mtext>month</mtext><mo>)</mo>
  </mrow>
</math>
</div>

`sim` is the visual similarity to each species name, `P(species | cell, month)` comes from iNaturalist sightings counted on a 27 km global grid, and `T` and `beta` are fitted weights that balance visual evidence against geography:

![Bayesian log-space reranking: left panel shows the log P curve flattening for common birds and plunging to -5.9 when absent; right panel shows the sim/T vs beta*log P tug-of-war](bayes-rerank.svg "Because log P flattens out for common birds and plunges near zero, small abundance differences barely shift common species while absent lookalikes drop off a cliff, unless a sharp photo's visual score (sim/T) is strong enough to overcome the penalty.")

On NABirds (24,615 photos with location and date metadata), this location-and-month prior produces the **+3.4 point** hatched lift in the chart above (`86.9%` to `90.3%` top-1, and `96.9%` to `98.3%` top-5), bringing the 39M model level with 632M BioCLIP 2.5.[^nabirds-geo] Month seasonality is already baked into that figure (accounting for ~1.2 points over location alone in calibration, since migratory birds like Chinese Egret breed near Fujian in summer and barely appear in January).

Comparing every geographic data source I tested settled BirdLife on the spot:

| Geographic signal | Top-1 lift | Shipped? |
|---|---:|---|
| **iNaturalist location + month** *(on NABirds)* | **+3.4 pts** | Yes |
| **BirdLife range maps** *(added on top of iNat)* | +0.3 pts | No (deleted) |
| **eBird / GBIF counts** *(fitted on top of iNat)* | 0.0 pts | No |
| **eBird / GBIF counts** *(summed naively)* | −1.4 pts | No |
{.post-table-left}

Range maps tell you where a bird *can* exist, not how common it is there in January. Once real sighting counts did the heavy lifting, all 681K BirdLife blobs weren't worth keeping.

Here's that Xiamen Little Egret (Xiamen's literal city bird, nicknamed 鹭岛 / "Egret Island") in the app with location off vs on:

<div class="post-img-pair">

![WingDex with location off on my Xiamen Little Egret: Chinese Egret 56%, Little Egret 4th at 3%](egret-location-off.png "Location off: Chinese Egret 56%, Little Egret 4th at 3%.")

![WingDex with location on at Wuyuan Bay: Little Egret #1 at 97%](egret-location-on.png "Location on (五缘湾): Little Egret #1 at 97%.")

</div>

[^nabirds-geo]: NABirds itself doesn't include original GPS, so those 24,615 coordinates come from Mac Aodha et al.'s geo-prior release (which pairs each image with an eBird observation of the same species), making +3.4 an upper bound for North American species.

[^taxonomies]: I assumed Latin scientific names meant there was one universal bird list, until ~1,183 of BirdLife's maps failed to match my eBird-based species list (including a Fork-tailed Sunbird I photographed in Zhangzhou). Different checklists split and lump populations differently, so I had to build a crosswalk through [AviList](https://www.avilist.org/) to recover 223 of them.

## A reverse geocoder service, but just for birding

At that point, bird ID and location ranking were completely free and on-device. That left one last third-party API meter: outing names. When WingDex clusters a walk's photos into an outing, EXIF only gives you raw GPS coordinates, and an outing needs a real spot name like "Union Bay Natural Area".

I was originally using [Geoapify](https://www.geoapify.com/)'s free tier, which actually worked pretty well (it even supported filtering to parks and natural areas). Still, it was a metered external API sitting on a critical path: without reverse geocoding, outings fall back to raw coordinates. Trying nearest-point lookups over [Wikidata](https://www.wikidata.org/) got closer to self-hosting, but broke down inside big parks: standing inside Seattle's Discovery Park returned "Kiwanis Ravine", a tiny feature inside the park.

![WingDex reverse geocoder: Client sends GPS to Cloudflare Worker, which uses an in-memory PMTiles directory cache to fetch one byte-range vector tile from R2, runs point-in-polygon ranking, and returns Union Bay Natural Area in 18 ms](geocoder-pipeline.svg "Turning GPS coordinates into a park name in ~18 ms with one byte-range read from R2.")

To own that piece completely, I filtered [OpenStreetMap](https://www.openstreetmap.org/)'s parks, reserves, lakes, marshes, and islets into a single 1.53 GiB [PMTiles](https://docs.protomaps.com/pmtiles/) archive on R2, with two layers packed into each tile (one layer for features and one layer for ISO region codes needed by eBird export).

![Vector tile covering Seattle's Discovery Park, South Beach, and Lake Washington Ship Canal with 234 polygons](pmtile-discovery-park.png "One 20.7 KB vector tile covering Seattle's Discovery Park, South Beach, and the Ship Canal (234 polygons ready for point-in-polygon lookup).")

The tricky part wasn't serving the tiles, it was deciding which OpenStreetMap features count for birding. Preferring containment inside a park over a nearer point feature, resolving overlapping polygons, and ranking parks above hotels and creeks (like Ravenna Creek beating Union Bay Natural Area) turned into its own project, so I'll save that for a separate post.

## Beta testing reality checks

Once it worked on my own photos, I handed WingDex to my wife and friends, who immediately broke it in ways my clean bird benchmarks never tested.

### Dogs are sometimes owls

Normal people don't have hundreds of GPS-tagged bird photos sitting on their phones, so beta testers immediately fed WingDex whatever was in their camera roll. Mostly dogs.

Because every label in the classifier is a bird, a dog just gets matched to whichever bird looks least wrong. My wife filed [Dogs are sometimes owls](https://github.com/jlian/wingdex/issues/387):

![WingDex identifying a dog photo as an American Barn Owl at 24% next to a Barn Owl reference photo](dog-american-barn-owl.png "One of eight dogs WingDex classified as an owl.")
{.post-img-narrow}

Forward-facing eyes on a flat-ish face, I guess? No simple confidence threshold on species scores could block non-birds without rejecting way too many real birds. Instead, I trained a tiny binary classifier on WingCLIP's embeddings (against 10,000 non-bird wildlife photos like squirrels and frogs, plus [Imagenette](https://github.com/fastai/imagenette)) and tacked its weights onto the end of the species matrix as one extra row:

![1x768 photo vector multiplied by the 10,995x768 species matrix with an appended Bird / Not-Bird row](bird-probe.svg)

That extra row acts as a sub-kilobyte "none of the above" check inside the exact same matrix multiply,[^matmul] with no second model to download. It's tuned to wrongly reject only about 1 in 200 real birds, which leaves a few dogs disguised as Barn Owls.

[^matmul]: Inference already multiplies your `1 × 768` photo vector against a `10,994 × 768` matrix of species embeddings. Appending one more row (`10,995`) costs less than 1 KB on disk and adds ~0.009% extra arithmetic, making the bird/not-bird check effectively free compared to loading and running a separate neural network.

### Extinct birds, hybrids, and eBird quirks

Choosing full eBird CSV compatibility brought its own surprises. eBird keeps extinct species in its taxonomy for historical records, which led to one of my test entries logging a confirmed sighting of a Paradise Parrot (extinct since 1927) at Taipei Zoo, politely badged "Rarely seen here":

![WingDex species page for the Paradise Parrot, extinct since 1927, showing a confirmed sighting at Taipei Zoo badged "Rarely seen here"](paradise-parrot-taipei-zoo.png "Extinct since 1927, yet only 'Rarely seen here.'")
{.post-img-narrow}

On top of the 173 extinct species I stripped from the classifier, eBird's taxonomy also includes nearly 6,900 non-species entries like slash-separated lookalikes (`Greater/Lesser Scaup`), hybrids (`Anser indicus x caerulescens`), and domestic forms. WingCLIP will never output those, yet importing and re-exporting real eBird checklists meant WingDex still had to store, display, and round-trip them without mangling their scientific names. Switching observations to key on eBird species codes (backed by a lazy-loaded display sidecar for non-classifier taxa) finally untangled all of it.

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
- **Free and non-commercial:** Anonymous mode works immediately, sign-in is passkeys-first or OAuth (no passwords, no marketing emails), and WingDex is 100% non-commercial with nothing paywalled.

Two days after launching on the App Store, I filed the USPTO Statement of Use with the live App Store listing as the specimen:

![USPTO email receipt titled "Received Your Allegation of Use" for WINGDEX](uspto-allegation-of-use.png "You gotta love that the USPTO calls it an 'Allegation of Use.'")

Everything is out there: [WingDex](https://wingdex.app), [the GitHub repo](https://github.com/jlian/wingdex), [WingCLIP-0.3 on Hugging Face](https://huggingface.co/johnlian/WingCLIP-0.3), and the [model card](https://github.com/jlian/wingdex/blob/main/ml/README.md).

None of this was strictly necessary, and it definitely didn't save me any time over tapping through Merlin, yet it was a blast to build and I'm genuinely happy with how the model turned out. Huge thanks to the open data and open models this stands on: [iNaturalist](https://www.inaturalist.org/) and the 62,423 photographers whose photos trained the model, Wikipedia and Wikimedia Commons, [BioCLIP](https://imageomics.github.io/bioclip-2/) and Imageomics, [NABirds](https://dl.allaboutbirds.org/nabirds) and the Cornell Lab, [BirdLife International](https://datazone.birdlife.org/), OpenStreetMap, [AviList](https://www.avilist.org/), and eBird.

If you're one of the [dozens of us](https://knowyourmeme.com/photos/1645190-arrested-development) reverse birders who come home from trips with a folder full of mystery birds, give WingDex a try, and if you have feedback, [drop me a note](/about/#contact).
