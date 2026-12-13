# Product imagery

The originals in `public/images/products/` matched the six supplied attachments by SHA-256 and remain unchanged. The built-in imagegen tool created transparent product sheets and two campaign images. Their cells were packaged as WebP files in [public/images/shop](../public/images/shop). No CSS recoloring is used.

| Input | Output within public/images/shop | Interpretation |
|---|---|---|
| hoodie.png | hoodie-{black,white,gray,beige,green}-{front,back}.webp | Front reference, reconstructed rear and color mockups |
| t-shirt.jpg | t-shirt-{white,black,green}-{front,back}.webp | Paired crew-neck reference |
| polo.jpg | polo-{black,white,green}-{front,back}.webp | Paired collar and placket reference |
| 20.png, 21.png, 22.png | tote-natural.webp, tote-burgundy.webp, tote-gray.webp | Logo-free reconstructions of the supplied cotton, red canvas and linen bags |
| Tote references | tote-black.webp | Extra color visualization |
| Campaign and album references | campaign.webp, sample-0.webp to sample-3.webp | Illustrative styling and artwork, not evidence of past customer orders |

Only one view was supplied per tote. Both sides use the same clean blank with independent artwork. Standard and oversized cuts share a family mockup. Separate back, fit-specific and color-calibrated photography would be needed for exact manufacturing references. The 600 × 700 guide coordinates in `src/utils/mockups.js` are preview coordinates.

The ZIP was inspected in place. The new gallery uses the template's horizontal photo strip, tilted prints, motion and hover lift with native swiping, focusable links and arrows. No template branding or photos were copied.

## Built-in prompt set

### tote

References included 20.png 21.png 22.png.

Use case: precise-object-edit. All 3 images are edit targets. Remove ALL logos and printing from the three tote bags, recreate the weave under them, preserve colors, material, shapes, proportions and long handles. Produce one wide catalog sprite sheet 3:2 with FOUR isolated full tote bags, each centered in its own equal-width vertical quarter, at x 12.5%,37.5%,62.5%,87.5%. In order natural tan cotton, burgundy red, grey linen exactly matching respective reference, and an extra jet black cotton version. Equally tall normalized bags, straps up, orthographic straight on, plain clean cotton woven texture, no text graphics or shadow. Completely separate, transparent background, no crops.

### hoodie

References included hoodie.png.

Use case: product-mockup. Match the reference black hoodie exactly. Produce a transparent tall 2:3 e-commerce texture atlas with a STRICT GRID of 2 columns x 4 rows, 8 whole isolated hoodies total. LEFT column always front (strings & pocket), RIGHT column matching BACK (hood down on back, no strings, no pocket). Row one black. Second row pure white. Third row heather grey. Fourth row sand beige. Perfectly aligned each centered and equal size, natural dimensional textile folds like reference, studio photographs; straight hanging sleeves. Even small transparent gaps all around, nothing touching or cropped. No letters, graphics, labels or ground shadows.

### shirts

References included t-shirt.jpg polo.jpg.

Use case: product-mockup. Match these two product reference photos for an ecommerce transparent sprite sheet. Strict 2 columns x 4 rows grid of 8 isolated full shirts in a tall 1:2 sheet. Left column front, right column matching back view (no buttons on back). Row 1: the reference short sleeve WHITE crew neck T-shirt front and back. Row 2: same T-shirt black front and back. Row 3: the reference BLACK polo shirt front and back. Row 4: same polo shirt white front and back. Soft fabric folds, natural photorealistic dimensions, sharp high detail, square-on, no model. Equal size aligned pairs centered in equal cells, narrow gaps between items. No contact, no cropping, no text, no shadows, no logos.

### hero

References included hoodie.png 20.png t-shirt.jpg.

Use case: ads-marketing. Produce one horizontal 3:2 premium fashion campaign photograph for AG, a contemporary Mongolian clothing label. Tight waist-up rear three-quarter studio portrait of two young adult Mongolian models shoulder to shoulder, man on left wearing deep pine forest green cotton hoodie like reference with hood DOWN and a bold large warm ivory silkscreen graphic of a finely drawn Mongolian mountain range with sun and flowing river, graphic on the back, woman on right in plain white oversized short sleeve t-shirt with hair in a relaxed bun, carrying a large natural oatmeal canvas tote like reference on shoulder with matching green art print. Both facing away, his short black hair and her elegant profile visible as she looks to the right. Relaxed, stylish, tactile, daylight, soft directional shadow. Seamless very pale warm light grey background. Fill composition with clothes and artwork. No lettering or brand names, no original tote artwork, no UI. Don't crop tops of heads.

### album

References included hoodie.png polo.jpg 21.png t-shirt.jpg.

Use case: photorealistic-natural. Make one square contact sheet of FOUR different full bleed independent premium fashion editorial photographs arranged in exact equal quadrants, no margins, no borders. Contemporary Mongolian streetwear studio. Upper left macro close-up folded black fleece hoodie with a small embroidered ivory line art pine tree on heart positioned near strings. Upper right close up of burgundy tote from reference carried on shoulder outdoors in sunshine with original logo replaced with white abstract floral screen print. Lower left young adult Mongolian male model in black polo with tiny stitched white mountain emblem at chest outside in architectural setting. Lower right overhead shot of white t-shirt with beautifully detailed oversize green illustration of running wild horses and sun screen printed on back on a wood work desk with silk screen edge. Muted film color palette, warm light, tactile high end photography. No text, no brands.

### green

References included hoodie.png t-shirt.jpg polo.jpg.

Use case: product-mockup. Match reference product shapes exactly. ONE transparent ecommerce atlas two columns by three rows, 6 separated garments. All in the SAME DEEP FOREST PINE GREEN #18392b cotton fabric. Each row shows a straight-on front view on left, matching rear view on right. First row reference hoodie with drawstrings, rear hood down; second row reference crew neck t-shirt; third row reference short sleeved polo shirt. Perfectly centered in 6 equal grid cells. No text, no labels, no logo, no ground shadows. Hanging straight, full silhouette in frame, tactile cotton weave and studio light.
