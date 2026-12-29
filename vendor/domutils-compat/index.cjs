// 기존 수집기의 태그 판별만 원래 제공처에서 가져오고 중복 제거는 보안 수정 버전에 맡긴다.
const secure = require("domutils-secure");
const { isTag } = require("domhandler");

// 두 가지 모듈 로딩 방식에서 같은 함수를 찾을 수 있도록 이름을 명시한다.
Object.assign(exports, secure);
exports.isTag = isTag;
exports.getChildren = secure.getChildren;
exports.getSiblings = secure.getSiblings;
exports.nextElementSibling = secure.nextElementSibling;
exports.prevElementSibling = secure.prevElementSibling;
exports.uniqueSort = secure.uniqueSort;
exports.innerText = secure.innerText;
exports.textContent = secure.textContent;
exports.removeElement = secure.removeElement;
exports.getFeed = secure.getFeed;
exports.find = secure.find;
exports.existsOne = secure.existsOne;
exports.findAll = secure.findAll;
exports.findOne = secure.findOne;
exports.getAttributeValue = secure.getAttributeValue;
exports.getName = secure.getName;
exports.getParent = secure.getParent;
exports.getText = secure.getText;
exports.hasAttrib = secure.hasAttrib;
exports.removeSubsets = secure.removeSubsets;
