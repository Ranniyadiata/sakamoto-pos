/**
 * Speed Insights injection service for Vercel Speed Insights
 * Injects the Speed Insights script into HTML pages
 */

function injectSpeedInsights(html) {
  const source = String(html || "");
  
  // Check if Speed Insights is already injected
  if (source.includes("data-sakamoto-speed-insights")) {
    return source;
  }

  // Speed Insights script injection for vanilla/Express applications
  // Based on https://vercel.com/docs/speed-insights/quickstart
  const speedInsightsMarkup = [
    '<script data-sakamoto-speed-insights>',
    '  window.si = window.si || function () { (window.siq = window.siq || []).push(arguments); };',
    '</script>',
    '<script defer src="/_vercel/speed-insights/script.js" data-sakamoto-speed-insights></script>'
  ].join('\n');

  // Inject before closing </head> tag if present, otherwise prepend
  if (source.includes("</head>")) {
    return source.replace("</head>", speedInsightsMarkup + "\n</head>");
  }
  
  return speedInsightsMarkup + source;
}

module.exports = {
  injectSpeedInsights
};
