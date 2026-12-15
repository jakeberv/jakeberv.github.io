---
layout: archive
permalink: /background/
title: "Background"
search_type: Pages
---

{::options parse_block_html="true" /}

{% include appointment.html %}
{% assign fellowship = site.data.appointments.michigan %}
<div class="bg-page">

<div class="bg-current bg-current--{{ appointment_id }}">
<div class="bg-current__text" markdown="1">
<p class="bg-kicker">Current</p>

{% if appointment_id == "michigan" %}
Jake is currently supported by an
[Eric and Wendy Schmidt AI in Science Postdoctoral Fellowship]({{ fellowship.program_url }})
at the {{ fellowship.institution }}.
{% else %}
Since {{ appointment.display_start }}, Jake has been an **{{ appointment.title }}** in the {{ appointment.department }}, {{ appointment.college }}, at the {{ appointment.institution }}. He leads the {{ site.data.lab.name }}.
{% endif %}
</div>

{% if appointment_id == "michigan" %}
<div class="bg-current__logo">
<a href="https://www.schmidtsciences.org/" target="_blank" rel="noopener">
<img src="/images/SchmidtSciencesLogo.png" alt="Schmidt Sciences Logo" loading="lazy" decoding="async">
</a>
{% else %}
<div class="bg-current__logo bg-current__logo--charlotte">
<a href="https://www.charlotte.edu/">
<img src="{{ '/images/unc-charlotte.png' | relative_url }}" alt="{{ appointment.short_name }}" width="1331" height="681" decoding="async">
</a>
{% endif %}
</div>
</div>

<hr class="bg-divider" />

<div class="bg-section">
<p class="bg-kicker">Previously</p>

<ul class="bg-timeline">
{% unless appointment_id == "michigan" %}
<li class="bg-item">
<div class="bg-when">{{ fellowship.display_dates }}</div>
<div class="bg-what" markdown="1">
**{{ fellowship.title }}**, {{ fellowship.institution }} — <a href="{{ fellowship.program_url }}">program</a>.
</div>
</li>
{% endunless %}

<li class="bg-item">
<div class="bg-when">2019–2023</div>
<div class="bg-what" markdown="1">
**Life Sciences Fellow**, University of Michigan — <a href="https://lifescifellows.umich.edu/" target="_blank" rel="noopener">program</a>.
</div>
</li>

<li class="bg-item">
<div class="bg-when">2013–2019</div>
<div class="bg-what" markdown="1">
**PhD**, Cornell University — Cornell’s <a href="https://www.birds.cornell.edu/home/" target="_blank" rel="noopener">Laboratory of Ornithology</a>.  
As a graduate student, Jake investigated several <a href="https://jakeberv.com/publication/2019-08-30-Berv_2019">dimensions of biodiversity</a>, applying Systematic Biology, Population Genomics, and Paleontology.  

[Key Paper 1](https://jakeberv.com/publication/2018-01-01-Berv_Field_2018){: .btn--research}
[Publisher's Award](https://academic.oup.com/sysbio/pages/publishers_award?login=false#:~:text=Genomic%20Signature%20of,Berv%20et%20al.){: .btn--research}
[Key Paper 2](https://github.com/jakeberv/jakeberv.github.io/raw/master/files/pdf/papers/Berv_et_al_2021.pdf){: .btn--research}
[2019 Defense Seminar](https://www.youtube.com/watch?v=8A-j2DccpTw&list=PLt6TWRNEKcmUMXvUPbpFPVvb7Z8d0UbaN){: .btn--research}
</div>
</li>

<li class="bg-item">
<div class="bg-when">2010–2013</div>
<div class="bg-what" markdown="1">
**Researcher**, <a href="https://prumlab.yale.edu/" target="_blank" rel="noopener">Prum Lab</a> (Yale) — focused on evolutionary relationships
<a href="https://www.sciencedirect.com/science/article/pii/S105579032100138X" target="_blank" rel="noopener">within</a> and
<a href="https://www.nature.com/articles/nature15697" target="_blank" rel="noopener">among</a> bird species.
</div>
</li>

<li class="bg-item">
<div class="bg-when">2006–2010</div>
<div class="bg-what" markdown="1">
**B.S.**, <a href="https://eeb.yale.edu/" target="_blank" rel="noopener">Yale University</a> — senior thesis investigated patterns of phylogeographic congruence among co-distributed open-habitat specialists
<a href="https://jakeberv.github.io/publication/2021-03-08-vanEls_et_al_2021" target="_blank" rel="noopener">across the Amazon basin</a>.
</div>
</li>
</ul>
</div>

<hr class="bg-divider" />

{% include career-footprint-map.html %}

<hr class="bg-divider" />

<div class="bg-section">
<p class="bg-kicker">Affiliations</p>

<ul class="bg-affiliations">
{% if appointment.department_url %}
<li><a href="{{ appointment.department_url }}">{{ appointment.department }}</a></li>
{% else %}
<li><a href="https://lsa.umich.edu/eeb/people/postdoctoral-fellows/jacob-berv.html" target="_blank" rel="noopener">Department of Ecology and Evolutionary Biology</a></li>
<li><a href="https://lsa.umich.edu/earth/research/paleontology.html" target="_blank" rel="noopener">Earth and Environmental Sciences</a></li>
<li><a href="https://lsa.umich.edu/ummz" target="_blank" rel="noopener">Museum of Zoology</a></li>
<li><a href="https://midas.umich.edu/" target="_blank" rel="noopener">Institute for Data Science</a></li>
<li><a href="http://bcweeks.weebly.com/" target="_blank" rel="noopener">School for Environment and Sustainability</a></li>
{% endif %}
</ul>
</div>

</div>
