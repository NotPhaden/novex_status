module.exports = (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json({
    ok: true,
    hosting: "Vercel",
    mode: "serverless",
    source: "https://klar.gg/status/",
    localComputerRequired: false
  });
};
